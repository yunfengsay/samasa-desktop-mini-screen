import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Dashboard } from './pages/Dashboard'
import { Slideshow } from './pages/Slideshow'
import { Editor } from './pages/Editor'
import { Video } from './pages/Video'
import { ApiDocs } from './pages/ApiDocs'
import { Settings } from './pages/Settings'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/slideshow" element={<Slideshow />} />
          <Route path="/editor" element={<Editor />} />
          <Route path="/video" element={<Video />} />
          <Route path="/api-docs" element={<ApiDocs />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
