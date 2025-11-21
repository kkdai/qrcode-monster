import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5QrcodeScanner } from 'html5-qrcode'
import useMonsterStore from '../stores/useMonsterStore'
import { Camera, Sparkles } from 'lucide-react'

function ScanPage() {
  const navigate = useNavigate()
  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [testInput, setTestInput] = useState('')
  const { scanQRCode } = useMonsterStore()

  useEffect(() => {
    let scanner = null

    if (scanning && !result) {
      scanner = new Html5QrcodeScanner('qr-reader', {
        qrbox: 250,
        fps: 10,
      })

      scanner.render(
        async (decodedText) => {
          console.log('QR Code decoded:', decodedText)
          scanner.clear()
          setScanning(false)
          await handleScan(decodedText)
        },
        (error) => {
          console.warn('QR Scan error:', error)
        }
      )
    }

    return () => {
      if (scanner) {
        scanner.clear().catch(console.error)
      }
    }
  }, [scanning, result])

  const handleScan = async (qrContent) => {
    try {
      setError(null)
      const data = await scanQRCode(qrContent)

      setResult(data)

      // 3秒後跳轉到怪獸列表
      setTimeout(() => {
        navigate('/monsters')
      }, 3000)
    } catch (err) {
      setError(err.response?.data?.message || err.message || '掃描失敗')
      setResult(null)
    }
  }

  const handleTestScan = async () => {
    if (!testInput.trim()) return
    await handleScan(testInput)
  }

  const handleStartScan = () => {
    setScanning(true)
    setResult(null)
    setError(null)
  }

  if (result) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-purple-400 to-pink-400 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-2xl">
          <div className="mb-6">
            <div className="text-6xl mb-4 animate-bounce">
              {getElementEmoji(result.monster.element)}
            </div>
            <Sparkles className="inline-block text-yellow-500 animate-pulse" size={32} />
          </div>

          <h2 className="text-3xl font-bold mb-2">{result.message}</h2>

          <div className="bg-gray-100 rounded-lg p-4 my-4">
            <p className="font-bold text-xl mb-2">{result.monster.name}</p>
            <div className="flex justify-around text-sm">
              <div>
                <span className="text-gray-600">HP</span>
                <p className="font-bold">{result.monster.hp}</p>
              </div>
              <div>
                <span className="text-gray-600">ATK</span>
                <p className="font-bold">{result.monster.atk}</p>
              </div>
              <div>
                <span className="text-gray-600">DEF</span>
                <p className="font-bold">{result.monster.def}</p>
              </div>
              <div>
                <span className="text-gray-600">MP</span>
                <p className="font-bold">{result.monster.mp}</p>
              </div>
            </div>
          </div>

          <div className="text-yellow-600 font-bold mb-4">
            +{result.rewards.coins} 金幣
          </div>

          <p className="text-gray-500 text-sm">即將跳轉到怪獸列表...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold mb-6 text-center">掃描 QR Code</h1>

      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
          {error}
        </div>
      )}

      {!scanning ? (
        <div className="space-y-4">
          <button
            onClick={handleStartScan}
            className="w-full bg-blue-500 text-white py-4 px-6 rounded-lg font-bold text-lg hover:bg-blue-600 active:scale-95 transition-all flex items-center justify-center gap-2"
          >
            <Camera size={24} />
            開啟相機掃描
          </button>

          <div className="text-center text-gray-500">或</div>

          <div className="card">
            <h3 className="font-bold mb-3">測試模式</h3>
            <p className="text-sm text-gray-600 mb-3">
              輸入任意文字來測試怪獸生成
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleTestScan()}
                placeholder="例如: test-monster-123"
                className="flex-1 px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={handleTestScan}
                className="btn-primary"
                disabled={!testInput.trim()}
              >
                生成
              </button>
            </div>
          </div>

          <div className="card bg-blue-50">
            <h3 className="font-bold mb-2">💡 提示</h3>
            <ul className="text-sm text-gray-700 space-y-1">
              <li>• 掃描任意 QR Code 生成獨特怪獸</li>
              <li>• 每個 QR Code 只能掃描一次</li>
              <li>• 不同 QR Code 生成不同屬性怪獸</li>
              <li>• 稀有度隨機：傳說 2%, 史詩 8%, 稀有 30%, 普通 60%</li>
            </ul>
          </div>
        </div>
      ) : (
        <div>
          <div id="qr-reader" className="mb-4"></div>
          <button
            onClick={() => setScanning(false)}
            className="w-full btn-secondary"
          >
            取消掃描
          </button>
        </div>
      )}
    </div>
  )
}

// 輔助函數
function getElementEmoji(element) {
  const emojiMap = {
    fire: '🔥',
    water: '💧',
    electric: '⚡',
    wood: '🌿',
  }
  return emojiMap[element] || '❓'
}

export default ScanPage
