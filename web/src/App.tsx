import { useLayoutEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useDefaultLanguage } from './lib/useLanguage'
import { Home } from './pages/Home'
import { How } from './pages/How'
import { Key } from './pages/Key'
import { Letter } from './pages/Letter'
import { Read } from './pages/Read'

/** A new page starts at its top: "Make it simple" sits low on the Read page, the first screen must not. */
function ScrollToTop(): null {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])
  return null
}

export default function App(): React.ReactElement {
  const [language, setLanguage] = useDefaultLanguage()
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Home language={language} onLanguage={setLanguage} />} />
        <Route path="/read" element={<Read language={language} onLanguage={setLanguage} />} />
        <Route path="/letter/:id" element={<Letter />} />
        <Route path="/how" element={<How language={language} />} />
        <Route path="/key" element={<Key language={language} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
