import { Router, Request, Response } from 'express';
import { prisma } from '../prisma.js';
import { authMiddleware, requireRole, AuthRequest } from '../middleware/auth.js';

const router = Router();

// 1. GET ALL OFFLINE KIOSKS
router.get('/', async (_req: Request, res: Response) => {
  try {
    const kiosks = await prisma.offlineKiosk.findMany({
      orderBy: [{ status: 'asc' }, { city: 'asc' }, { name: 'asc' }],
    });

    const activeCount = kiosks.filter((k) => k.status === 'ACTIVE').length;
    const comingSoonCount = kiosks.filter((k) => k.status === 'COMING_SOON').length;

    res.json({
      success: true,
      total: kiosks.length,
      activeCount,
      comingSoonCount,
      items: kiosks,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. GET SINGLE KIOSK
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const kiosk = await prisma.offlineKiosk.findUnique({
      where: { id: req.params.id },
    });
    if (!kiosk) {
      return res.status(404).json({ error: 'Kiosk not found' });
    }
    res.json({ success: true, kiosk });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. CREATE / REGISTER KIOSK (ADMIN ONLY)
router.post('/', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { name, city, address, description, latitude, longitude, status } = req.body;
    if (!name || !city || !address) {
      return res.status(400).json({ error: 'name, city, and address are required.' });
    }

    const kiosk = await prisma.offlineKiosk.create({
      data: {
        name,
        city,
        address,
        description: description || null,
        latitude: latitude ? parseFloat(latitude) : null,
        longitude: longitude ? parseFloat(longitude) : null,
        status: status || 'COMING_SOON',
      },
    });

    res.json({ success: true, kiosk });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

