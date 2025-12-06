import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import dotenv from 'dotenv'
import rateLimit from 'express-rate-limit'
import path from 'path'
import { fileURLToPath } from 'url'

// Load environment variables
dotenv.config()

// Initialize i18n
import './config/i18n.js'

// Import language middleware
import { languageMiddleware } from './middleware/language.js'

// ES Module dirname equivalent
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = process.env.PORT || 3001

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
})

// Middleware
app.use(helmet())
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:3000',
  credentials: true,
}))
app.use(morgan('dev'))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use('/api/', limiter)

// Language detection middleware
app.use(languageMiddleware)

// Routes
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    message: 'QR Code Monster API is running',
    timestamp: new Date().toISOString(),
  })
})

// Import routes
import scanRoutes from './routes/scan.js'
import monsterRoutes from './routes/monsters.js'

// Use routes
app.use('/api/scan', scanRoutes)
app.use('/api/monsters', monsterRoutes)

// Serve static files from frontend build (for production)
if (process.env.NODE_ENV === 'production') {
  const publicPath = path.join(__dirname, '..', 'public')

  // Serve static files
  app.use(express.static(publicPath))

  // Handle client-side routing - send all non-API requests to index.html
  app.get('*', (req, res) => {
    res.sendFile(path.join(publicPath, 'index.html'))
  })
}

// 404 handler for API routes (in development only)
if (process.env.NODE_ENV !== 'production') {
  app.use((req, res) => {
    res.status(404).json({
      error: 'Not Found',
      message: 'The requested resource was not found',
    })
  })
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack)
  res.status(500).json({
    error: 'Something went wrong!',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined,
  })
})

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server is running on http://localhost:${PORT}`)
  console.log(`📝 Environment: ${process.env.NODE_ENV}`)
  console.log(`🔗 API health check: http://localhost:${PORT}/api/health`)
})

export default app
