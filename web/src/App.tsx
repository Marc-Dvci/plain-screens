import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useDefaultLanguage } from './lib/useLanguage'
import { Home } from './pages/Home'
import { How } from './pages/How'
import { Letter } from './pages/Letter'
import { Read } from './pages/Read'

export default function App(): React.ReactElement {
  const [language, setLanguage] = useDefaultLanguage()
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home language={language} onLanguage={setLanguage} />} />
        <Route path="/read" element={<Read language={language} onLanguage={setLanguage} />} />
        <Route path="/letter/:id" element={<Letter />} />
        <Route path="/how" element={<How language={language} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
