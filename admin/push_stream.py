#!/usr/bin/env python3
"""
Push images or video frames to Samansa ESP32 for real-time display.

Usage:
    # Push a single image
    python push_stream.py --ip 192.168.1.100 image.jpg

    # Push all images in a directory (slideshow)
    python push_stream.py --ip 192.168.1.100 ./photos/ --fps 1

    # Push video frames
    python push_stream.py --ip 192.168.1.100 video.mp4 --fps 15

    # Push with auto-discovery
    python push_stream.py image.jpg
"""

import argparse
import io
import os
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

try:
    import requests
    from PIL import Image
except ImportError:
    print("Install dependencies: pip install requests Pillow")
    sys.exit(1)

DEFAULT_SCREEN_W = 960
DEFAULT_SCREEN_H = 360


def find_device() -> str | None:
    """Try to find the ESP32 on the network."""
    # Try mDNS
    for name in ["samansa.local", "ipstube.local"]:
        try:
            return socket.gethostbyname(name)
        except socket.gaierror:
            pass
    return None


def get_display_size(ip: str) -> tuple[int, int]:
    """Read the current display size from the device when available."""
    try:
        r = requests.get(f"http://{ip}/status", timeout=3)
        r.raise_for_status()
        status = r.json()
        width = int(status.get("screen_w", DEFAULT_SCREEN_W))
        height = int(status.get("screen_h", DEFAULT_SCREEN_H))
        return width, height
    except Exception:
        return DEFAULT_SCREEN_W, DEFAULT_SCREEN_H


def prepare_jpeg(img: Image.Image, width: int, height: int, quality: int = 85) -> bytes:
    """Resize image to screen dimensions and compress as JPEG."""
    # Resize to fit, maintaining aspect ratio with crop
    src_ratio = img.width / img.height
    dst_ratio = width / height

    if src_ratio > dst_ratio:
        # Source is wider — crop sides
        new_h = img.height
        new_w = int(new_h * dst_ratio)
        left = (img.width - new_w) // 2
        img = img.crop((left, 0, left + new_w, new_h))
    elif src_ratio < dst_ratio:
        # Source is taller — crop top/bottom
        new_w = img.width
        new_h = int(new_w / dst_ratio)
        top = (img.height - new_h) // 2
        img = img.crop((0, top, new_w, top + new_h))

    img = img.resize((width, height), Image.LANCZOS)
    img = img.convert("RGB")

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def push_jpeg(ip: str, jpeg_data: bytes) -> bool:
    """POST JPEG data to the device (multipart avoids binary truncation)."""
    try:
        r = requests.post(
            f"http://{ip}/push",
            files={"file": ("frame.jpg", jpeg_data, "image/jpeg")},
            timeout=5,
        )
        if r.status_code != 200:
            print(f"  /push -> {r.status_code}: {r.text[:120]}")
        return r.status_code == 200
    except requests.exceptions.RequestException as e:
        print(f"  Error: {e}")
        return False


def push_image(ip: str, path: Path, width: int, height: int, quality: int = 85):
    """Push a single image file."""
    print(f"[*] Loading {path.name}...")
    img = Image.open(path)
    jpeg_data = prepare_jpeg(img, width, height, quality)
    print(f"  JPEG: {len(jpeg_data)} bytes ({width}x{height})")
    ok = push_jpeg(ip, jpeg_data)
    print(f"  {'OK' if ok else 'FAILED'}")
    return ok


def push_directory(ip: str, path: Path, width: int, height: int, fps: float, quality: int, loop: bool):
    """Push all images in a directory as a slideshow."""
    exts = {".jpg", ".jpeg", ".png", ".bmp", ".gif", ".webp"}
    images = sorted(f for f in path.iterdir() if f.suffix.lower() in exts)

    if not images:
        print(f"No images found in {path}")
        return

    print(f"[*] Slideshow: {len(images)} images at {fps} fps")
    delay = 1.0 / fps

    try:
        while True:
            for i, img_path in enumerate(images):
                t0 = time.time()
                print(f"  [{i+1}/{len(images)}] {img_path.name}", end=" ", flush=True)

                img = Image.open(img_path)
                jpeg_data = prepare_jpeg(img, width, height, quality)
                ok = push_jpeg(ip, jpeg_data)
                elapsed = time.time() - t0
                actual_fps = 1.0 / elapsed if elapsed > 0 else 999

                print(f"{'OK' if ok else 'FAIL'} ({elapsed:.2f}s, {actual_fps:.1f} fps)")

                wait = delay - elapsed
                if wait > 0:
                    time.sleep(wait)

            if not loop:
                break
            print("  [Loop] Restarting slideshow...")

    except KeyboardInterrupt:
        print("\n[*] Stopped.")


def push_video(ip: str, path: Path, width: int, height: int, fps: float, quality: int, loop: bool):
    """Extract video frames with ffmpeg and push them."""
    # Check ffmpeg
    try:
        subprocess.run(["ffmpeg", "-version"], capture_output=True, check=True)
    except (FileNotFoundError, subprocess.CalledProcessError):
        print("ffmpeg not found. Install it: brew install ffmpeg")
        sys.exit(1)

    print(f"[*] Streaming video: {path.name} at {fps} fps")

    try:
        while True:
            # Use ffmpeg to extract frames to stdout as JPEG
            cmd = [
                "ffmpeg", "-i", str(path),
                "-vf", f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
                       f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2",
                "-r", str(fps),
                "-f", "image2pipe",
                "-vcodec", "mjpeg",
                "-q:v", str(max(1, min(31, 31 - quality * 31 // 100))),
                "-"
            ]

            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)

            frame_num = 0
            buf = bytearray()
            delay = 1.0 / fps

            while True:
                chunk = proc.stdout.read(4096)
                if not chunk:
                    break

                buf.extend(chunk)

                # Find JPEG boundaries (SOI: FFD8, EOI: FFD9)
                while True:
                    soi = buf.find(b'\xff\xd8')
                    if soi < 0:
                        break
                    eoi = buf.find(b'\xff\xd9', soi + 2)
                    if eoi < 0:
                        break

                    # Extract complete JPEG
                    jpeg_data = bytes(buf[soi:eoi + 2])
                    buf = buf[eoi + 2:]

                    t0 = time.time()
                    frame_num += 1
                    ok = push_jpeg(ip, jpeg_data)
                    elapsed = time.time() - t0
                    actual_fps = 1.0 / elapsed if elapsed > 0 else 999

                    print(f"\r  Frame {frame_num}: {len(jpeg_data)} bytes, "
                          f"{'OK' if ok else 'FAIL'}, "
                          f"{actual_fps:.1f} fps", end="", flush=True)

                    wait = delay - elapsed
                    if wait > 0:
                        time.sleep(wait)

            proc.wait()
            print(f"\n  Video done: {frame_num} frames")

            if not loop:
                break
            print("  [Loop] Restarting video...")

    except KeyboardInterrupt:
        print("\n[*] Stopped.")
        if 'proc' in locals():
            proc.kill()


def main():
    parser = argparse.ArgumentParser(
        description="Push images/video to Samansa ESP32 display"
    )
    parser.add_argument("source", help="Image file, directory of images, or video file")
    parser.add_argument("--ip", help="Device IP (auto-detect if omitted)")
    parser.add_argument("--fps", type=float, default=10, help="Target frame rate (default: 10)")
    parser.add_argument("--quality", type=int, default=85, help="JPEG quality 1-100 (default: 85)")
    parser.add_argument("--loop", action="store_true", help="Loop playback")
    parser.add_argument("--width", type=int, help="Override target width")
    parser.add_argument("--height", type=int, help="Override target height")
    args = parser.parse_args()

    # Find device
    ip = args.ip
    if not ip:
        print("[*] Searching for device...")
        ip = find_device()
        if not ip:
            print("[!] Device not found. Use --ip to specify.")
            sys.exit(1)
    print(f"[*] Target: {ip}")

    width, height = get_display_size(ip)
    if args.width:
        width = args.width
    if args.height:
        height = args.height
    print(f"[*] Display: {width}x{height}")

    source = Path(args.source)
    if not source.exists():
        print(f"[!] Not found: {source}")
        sys.exit(1)

    if source.is_dir():
        push_directory(ip, source, width, height, args.fps, args.quality, args.loop)
    elif source.suffix.lower() in {".jpg", ".jpeg", ".png", ".bmp", ".gif", ".webp"}:
        push_image(ip, source, width, height, args.quality)
    elif source.suffix.lower() in {".mp4", ".avi", ".mov", ".mkv", ".webm"}:
        push_video(ip, source, width, height, args.fps, args.quality, args.loop)
    else:
        print(f"[!] Unknown file type: {source.suffix}")
        sys.exit(1)


if __name__ == "__main__":
    main()
