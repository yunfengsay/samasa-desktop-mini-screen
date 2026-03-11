#!/usr/bin/env python3
"""
Plan A: Test the existing IPSTube firmware's web API.
Scans the local network for the device, then tries known endpoints.
"""

import argparse
import socket
import struct
import subprocess
import sys
import time
from pathlib import Path

try:
    import requests
except ImportError:
    print("pip install requests")
    sys.exit(1)


def get_screen_size(base: str) -> tuple[int, int]:
    """Read screen size from /status when available."""
    try:
        r = requests.get(f"{base}/status", timeout=3)
        r.raise_for_status()
        data = r.json()
        return int(data.get("screen_w", 960)), int(data.get("screen_h", 360))
    except Exception:
        return 960, 360


def scan_network_arp() -> list[str]:
    """Use ARP table to find devices on the local network."""
    print("[*] Checking ARP table...")
    try:
        result = subprocess.run(["arp", "-a"], capture_output=True, text=True, timeout=5)
        ips = []
        for line in result.stdout.splitlines():
            # Parse lines like: ? (192.168.1.100) at aa:bb:cc:dd:ee:ff on en0
            if "(" in line and ")" in line:
                ip = line.split("(")[1].split(")")[0]
                ips.append(ip)
        return ips
    except Exception as e:
        print(f"  ARP scan failed: {e}")
        return []


def scan_mdns() -> str | None:
    """Try mDNS names that the device might use."""
    names = ["ipstube.local", "samansa.local", "esp32.local", "esp32s3.local"]
    for name in names:
        try:
            ip = socket.gethostbyname(name)
            print(f"  [+] Found {name} -> {ip}")
            return ip
        except socket.gaierror:
            pass
    return None


def probe_http(ip: str, timeout: float = 1.0) -> bool:
    """Check if an HTTP server is running on the IP."""
    try:
        r = requests.get(f"http://{ip}/", timeout=timeout)
        return r.status_code < 500
    except Exception:
        return False


def test_endpoints(ip: str):
    """Test known firmware endpoints."""
    base = f"http://{ip}"
    print(f"\n[*] Testing endpoints on {base}")
    screen_w, screen_h = get_screen_size(base)
    print(f"  Screen size: {screen_w}x{screen_h}")

    # GET endpoints
    for path in ["/", "/status", "/cmd", "/www/", "/file"]:
        try:
            r = requests.get(f"{base}{path}", timeout=3)
            print(f"  GET {path:20s} -> {r.status_code} ({len(r.content)} bytes)")
            if r.status_code == 200 and len(r.content) < 2000:
                ct = r.headers.get("Content-Type", "")
                if "json" in ct or "text" in ct:
                    print(f"      Body: {r.text[:200]}")
        except requests.exceptions.RequestException as e:
            print(f"  GET {path:20s} -> FAILED ({e})")

    # Try uploading a test image
    print("\n[*] Attempting image upload...")
    try:
        from PIL import Image
        import io

        # Create a simple test image that matches the active panel size.
        img = Image.new("RGB", (screen_w, screen_h), (255, 0, 0))
        for x in range(screen_w):
            for y in range(screen_h):
                img.putpixel((x, y), (x * 255 // screen_w, y * 255 // screen_h, 128))

        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=80)
        jpeg_data = buf.getvalue()
        print(f"  Test JPEG size: {len(jpeg_data)} bytes")

        # Try various upload endpoints
        for path in ["/file", "/upload", "/push", "/api/upload"]:
            try:
                # multipart upload
                r = requests.post(
                    f"{base}{path}",
                    files={"file": ("test.jpg", jpeg_data, "image/jpeg")},
                    timeout=5,
                )
                print(f"  POST {path:20s} (multipart) -> {r.status_code}: {r.text[:200]}")
            except requests.exceptions.RequestException as e:
                print(f"  POST {path:20s} (multipart) -> FAILED ({e})")

            try:
                # raw body upload
                r = requests.post(
                    f"{base}{path}",
                    data=jpeg_data,
                    headers={"Content-Type": "image/jpeg"},
                    timeout=5,
                )
                print(f"  POST {path:20s} (raw)       -> {r.status_code}: {r.text[:200]}")
            except requests.exceptions.RequestException as e:
                print(f"  POST {path:20s} (raw)       -> FAILED ({e})")

    except ImportError:
        print("  Skipping image upload test (pip install Pillow)")


def main():
    parser = argparse.ArgumentParser(description="Test existing IPSTube firmware API")
    parser.add_argument("--ip", help="Device IP (skip scanning)")
    parser.add_argument("--scan-range", default="192.168",
                        help="IP prefix to scan (default: 192.168)")
    args = parser.parse_args()

    if args.ip:
        ip = args.ip
        print(f"[*] Using provided IP: {ip}")
    else:
        print("[*] Searching for ESP32 on local network...\n")

        # Try mDNS first
        ip = scan_mdns()

        if not ip:
            # Scan ARP table and probe each IP for HTTP
            arp_ips = scan_network_arp()
            candidates = [i for i in arp_ips if i.startswith(args.scan_range)]
            print(f"  Found {len(candidates)} IPs in {args.scan_range}.x.x range")

            for candidate in candidates:
                print(f"  Probing {candidate}...", end=" ", flush=True)
                if probe_http(candidate):
                    print("HTTP found!")
                    ip = candidate
                    break
                else:
                    print("no HTTP")

        if not ip:
            print("\n[!] No device found. Try:")
            print("    1. Check device is powered on and connected to WiFi")
            print("    2. Use --ip <address> if you know the IP")
            print("    3. Check serial output for IP address")
            sys.exit(1)

    print(f"\n[+] Device IP: {ip}")
    test_endpoints(ip)


if __name__ == "__main__":
    main()
