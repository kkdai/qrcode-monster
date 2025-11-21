import { useNavigate } from 'react-router-dom'
import { Camera, BookOpen } from 'lucide-react'

function HomePage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-400 to-purple-500 flex items-center justify-center p-4">
      <div className="text-center text-white">
        <h1 className="text-6xl font-bold mb-4">QR Monster</h1>
        <p className="text-xl mb-8">扫描 QR Code 收集你的怪物</p>

        <div className="space-y-4">
          <button
            onClick={() => navigate('/scan')}
            className="w-64 bg-white text-blue-500 py-4 px-8 rounded-full font-bold text-lg hover:bg-blue-50 active:scale-95 transition-all shadow-lg flex items-center justify-center gap-2 mx-auto"
          >
            <Camera size={24} />
            开始扫描
          </button>

          <button
            onClick={() => navigate('/monsters')}
            className="w-64 bg-transparent border-2 border-white text-white py-4 px-8 rounded-full font-bold text-lg hover:bg-white hover:text-blue-500 active:scale-95 transition-all flex items-center justify-center gap-2 mx-auto"
          >
            <BookOpen size={24} />
            查看怪物
          </button>
        </div>
      </div>
    </div>
  )
}

export default HomePage
