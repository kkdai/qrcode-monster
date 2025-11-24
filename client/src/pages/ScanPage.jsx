import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5QrcodeScanner } from 'html5-qrcode'
import useMonsterStore from '../stores/useMonsterStore'
import { Camera, Sparkles, AlertCircle } from 'lucide-react'

function ScanPage() {
  const navigate = useNavigate()
  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [cameraError, setCameraError] = useState(null)
  const [testInput, setTestInput] = useState('')
  const { scanQRCode } = useMonsterStore()
  const scannerRef = useRef(null)

  useEffect(() => {
    if (scanning && !result) {
      // 清除之前的錯誤
      setCameraError(null)

      // 初始化掃描器
      const scanner = new Html5QrcodeScanner('qr-reader', {
        qrbox: {
          width: 250,
          height: 250,
        },
        fps: 10,
        aspectRatio: 1.0,
        disableFlip: false,
        // 優先使用後置相機
        videoConstraints: {
          facingMode: 'environment'
        },
        formatsToSupport: [
          // 支援的 QR Code 格式
          0, // QR_CODE
        ],
      }, false)

      scannerRef.current = scanner

      scanner.render(
        async (decodedText) => {
          console.log('QR Code decoded:', decodedText)

          // 停止掃描
          scanner.clear().catch(console.error)
          scannerRef.current = null
          setScanning(false)

          // 處理掃描結果
          await handleScan(decodedText)
        },
        (errorMessage) => {
          // 這是正常的掃描過程中的錯誤，不需要顯示
          // console.warn('QR Scan error:', errorMessage)
        }
      ).catch((err) => {
        console.error('Scanner initialization error:', err)
        setCameraError('無法啟動相機：' + err.message)
        setScanning(false)
      })
    }

    return () => {
      // 清理掃描器
      if (scannerRef.current) {
        scannerRef.current.clear().catch(console.error)
        scannerRef.current = null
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
    setCameraError(null)
  }

  const handleStopScan = () => {
    if (scannerRef.current) {
      scannerRef.current.clear().catch(console.error)
      scannerRef.current = null
    }
    setScanning(false)
    setCameraError(null)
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
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4 flex items-start gap-2">
          <AlertCircle size={20} className="flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {cameraError && (
        <div className="bg-yellow-100 border border-yellow-400 text-yellow-700 px-4 py-3 rounded mb-4">
          <div className="flex items-start gap-2 mb-2">
            <AlertCircle size={20} className="flex-shrink-0 mt-0.5" />
            <span className="font-bold">相機啟動失敗</span>
          </div>
          <p className="text-sm mb-2">{cameraError}</p>
          <p className="text-sm">請確保：</p>
          <ul className="text-sm list-disc list-inside ml-2">
            <li>您已允許瀏覽器存取相機權限</li>
            <li>沒有其他應用程式正在使用相機</li>
            <li>使用 HTTPS 連線（本地開發使用 localhost）</li>
          </ul>
        </div>
      )}

      {!scanning ? (
        <div className="space-y-4">
          <button
            onClick={handleStartScan}
            className="w-full bg-blue-500 text-white py-4 px-6 rounded-lg font-bold text-lg hover:bg-blue-600 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg"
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
        <div className="space-y-4">
          <div className="card bg-green-50 border-green-200">
            <p className="text-center text-green-700 font-medium">
              📷 相機已啟動，請將 QR Code 對準畫面
            </p>
          </div>

          <div id="qr-reader" className="rounded-lg overflow-hidden shadow-lg"></div>

          <button
            onClick={handleStopScan}
            className="w-full btn-secondary py-3 font-bold"
          >
            取消掃描
          </button>

          <div className="card bg-gray-50">
            <p className="text-sm text-gray-600 text-center">
              提示：將 QR Code 置於掃描框內，保持穩定
            </p>
          </div>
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
