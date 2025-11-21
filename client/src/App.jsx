import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import HomePage from './pages/HomePage'
import ScanPage from './pages/ScanPage'
import MonstersPage from './pages/MonstersPage'
import MonsterDetailPage from './pages/MonsterDetailPage'
import BattlePage from './pages/BattlePage'
import PokedexPage from './pages/PokedexPage'
import SettingsPage from './pages/SettingsPage'

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="scan" element={<ScanPage />} />
          <Route path="monsters" element={<MonstersPage />} />
          <Route path="monster/:id" element={<MonsterDetailPage />} />
          <Route path="battle" element={<BattlePage />} />
          <Route path="pokedex" element={<PokedexPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </Router>
  )
}

export default App
