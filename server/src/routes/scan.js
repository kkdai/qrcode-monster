import express from 'express'
import { scanQRCode, generateMonsterQR } from '../controllers/scanController.js'

const router = express.Router()

// POST /api/scan - 扫描 QR Code 生成怪物
router.post('/', scanQRCode)

// POST /api/scan/generate - 生成专属 QR Code
router.post('/generate', generateMonsterQR)

export default router
