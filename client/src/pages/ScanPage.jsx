import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import jsQR from 'jsqr'
import useMonsterStore from '../stores/useMonsterStore'
import { Camera, Sparkles, AlertCircle, X } from 'lucide-react'

function ScanPage() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [cameraError, setCameraError] = useState(null)
  const [testInput, setTestInput] = useState('')
  const { scanQRCode } = useMonsterStore()

  // Refs for camera and canvas
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const animationFrameRef = useRef(null)

  // Start camera and QR scanning
  const startCamera = async () => {
    try {
      setCameraError(null)
      setError(null)

      // Request camera access with rear camera preference
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment', // Use rear camera on mobile
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      })

      streamRef.current = stream

      // Set video source
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.setAttribute('playsinline', true) // iOS support
        await videoRef.current.play()

        // Start QR scanning loop
        requestAnimationFrame(scanQRCodeFromVideo)
      }
    } catch (err) {
      console.error('Camera error:', err)
      let errorMessage = t('scan.cameraError')

      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        errorMessage = t('scan.permissionDenied')
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        errorMessage = t('scan.noCamera')
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        errorMessage = t('scan.cameraInUse')
      } else if (err.name === 'OverconstrainedError') {
        errorMessage = t('scan.cameraUnsupported')
      } else {
        errorMessage = `${t('scan.cameraStartFailed')}: ${err.message}`
      }

      setCameraError(errorMessage)
      setScanning(false)
    }
  }

  // Stop camera
  const stopCamera = () => {
    // Cancel animation frame
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = null
    }

    // Stop video stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    // Clear video element
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }

    setScanning(false)
  }

  // Scan QR code from video feed
  const scanQRCodeFromVideo = () => {
    if (!videoRef.current || !canvasRef.current || !scanning) {
      return
    }

    const video = videoRef.current
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')

    // Check if video is ready
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      // Set canvas size to match video
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight

      // Draw video frame to canvas
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

      // Get image data from canvas
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)

      // Try to decode QR code
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      })

      if (code && code.data && code.data.trim()) {
        console.log('QR Code detected:', code.data)

        // Stop camera
        stopCamera()

        // Process QR code
        handleScan(code.data.trim())
        return
      }
    }

    // Continue scanning
    animationFrameRef.current = requestAnimationFrame(scanQRCodeFromVideo)
  }

  // Handle QR code scan result
  const handleScan = async (qrContent) => {
    try {
      setError(null)

      // Validate qrContent
      if (!qrContent || !qrContent.trim()) {
        setError(t('scan.emptyContent'))
        setScanning(false)
        return
      }

      console.log('Sending QR content to API:', qrContent)
      const data = await scanQRCode(qrContent)

      setResult(data)

      // Navigate to monsters list after 3 seconds
      setTimeout(() => {
        navigate('/monsters')
      }, 3000)
    } catch (err) {
      console.error('Scan error:', err)
      setError(err.response?.data?.message || err.message || t('scan.scanFailed'))
      setResult(null)
      setScanning(false)
    }
  }

  // Handle test mode scan
  const handleTestScan = async () => {
    if (!testInput.trim()) return
    await handleScan(testInput)
  }

  // Handle start scan button
  const handleStartScan = () => {
    setScanning(true)
    setResult(null)
    setError(null)
    setCameraError(null)
  }

  // Handle stop scan button
  const handleStopScan = () => {
    stopCamera()
    setCameraError(null)
  }

  // Start camera when scanning is enabled
  useEffect(() => {
    if (scanning && !result) {
      startCamera()
    }

    // Cleanup on unmount
    return () => {
      // Cancel animation frame
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }

      // Stop video stream
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }

      // Clear video element
      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
    }
  }, [scanning, result])

  // Success result screen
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
                <span className="text-gray-600">{t('monsterDetail.hp')}</span>
                <p className="font-bold">{result.monster.hp}</p>
              </div>
              <div>
                <span className="text-gray-600">{t('monsterDetail.attack')}</span>
                <p className="font-bold">{result.monster.atk}</p>
              </div>
              <div>
                <span className="text-gray-600">{t('monsterDetail.defense')}</span>
                <p className="font-bold">{result.monster.def}</p>
              </div>
              <div>
                <span className="text-gray-600">{t('monsterDetail.mp')}</span>
                <p className="font-bold">{result.monster.mp}</p>
              </div>
            </div>
          </div>

          <div className="text-yellow-600 font-bold mb-4">
            +{result.rewards.coins} {t('scan.coins')}
          </div>

          <p className="text-gray-500 text-sm">{t('scan.redirecting')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold mb-6 text-center">{t('scan.title')}</h1>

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
            <span className="font-bold">{t('scan.cameraStartFailed')}</span>
          </div>
          <p className="text-sm mb-2">{cameraError}</p>
          <p className="text-sm">{t('scan.pleaseEnsure')}</p>
          <ul className="text-sm list-disc list-inside ml-2">
            <li>{t('scan.allowCamera')}</li>
            <li>{t('scan.noOtherApp')}</li>
            <li>{t('scan.useHttps')}</li>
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
            {t('scan.startCamera')}
          </button>

          <div className="text-center text-gray-500">{t('common.or')}</div>

          <div className="card">
            <h3 className="font-bold mb-3">{t('scan.testMode')}</h3>
            <p className="text-sm text-gray-600 mb-3">
              {t('scan.testModeDescription')}
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleTestScan()}
                placeholder={t('scan.testPlaceholder')}
                className="flex-1 px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={handleTestScan}
                className="btn-primary"
                disabled={!testInput.trim()}
              >
                {t('scan.generate')}
              </button>
            </div>
          </div>

          <div className="card bg-blue-50">
            <h3 className="font-bold mb-2">💡 {t('scan.tips')}</h3>
            <ul className="text-sm text-gray-700 space-y-1">
              <li>• {t('scan.tip1')}</li>
              <li>• {t('scan.tip2')}</li>
              <li>• {t('scan.tip3')}</li>
              <li>• {t('scan.tip4')}</li>
            </ul>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="card bg-green-50 border-green-200">
            <p className="text-center text-green-700 font-medium">
              📷 {t('scan.cameraActive')}
            </p>
          </div>

          {/* Camera preview */}
          <div className="relative rounded-lg overflow-hidden shadow-lg bg-black">
            <video
              ref={videoRef}
              className="w-full h-auto"
              playsInline
              muted
            />

            {/* Scanning overlay */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-64 h-64 border-4 border-green-500 rounded-lg relative">
                {/* Corner indicators */}
                <div className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-white rounded-tl-lg"></div>
                <div className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-white rounded-tr-lg"></div>
                <div className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-white rounded-bl-lg"></div>
                <div className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-white rounded-br-lg"></div>

                {/* Scanning line animation */}
                <div className="absolute top-0 left-0 right-0 h-1 bg-green-500 animate-scan"></div>
              </div>
            </div>
          </div>

          {/* Hidden canvas for QR processing */}
          <canvas ref={canvasRef} className="hidden" />

          <button
            onClick={handleStopScan}
            className="w-full bg-gray-500 text-white py-3 px-6 rounded-lg font-bold hover:bg-gray-600 active:scale-95 transition-all flex items-center justify-center gap-2"
          >
            <X size={20} />
            {t('scan.stopScanning')}
          </button>

          <div className="card bg-gray-50">
            <p className="text-sm text-gray-600 text-center">
              {t('scan.scanningTip')}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

// Helper function to get element emoji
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
