import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { prisma } from '../prisma.js';
import {
  getUserNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getUserNotificationPreferences,
  updateUserNotificationPreferences,
  unsubscribeViaToken,
  generateCandidateMatchNotifications,
} from '../services/notificationService.js';

const router = Router();

// 1. GET USER NOTIFICATIONS (Paginated, rechecking permissions at view time)
router.get('/', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const unreadOnly = req.query.unreadOnly === 'true';

    const result = await getUserNotifications(req.user!.userId, { page, limit, unreadOnly });
    res.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. GET UNREAD NOTIFICATION COUNT
router.get('/unread-count', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const unreadCount = await getUnreadNotificationCount(req.user!.userId);
    res.json({ success: true, unreadCount });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. MARK SINGLE NOTIFICATION AS READ
router.post('/:id/read', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const notification = await markNotificationAsRead(req.user!.userId, id);
    res.json({ success: true, notification });
  } catch (err: any) {
    res.status(err.message === 'Notification not found.' ? 404 : 500).json({ error: err.message });
  }
});

// 4. MARK ALL NOTIFICATIONS AS READ
router.post('/read-all', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await markAllNotificationsAsRead(req.user!.userId);
    res.json({ success: true, markedCount: result.count });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. GET NOTIFICATION PREFERENCES
router.get('/preferences', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const preferences = await getUserNotificationPreferences(req.user!.userId);
    res.json({ success: true, preferences });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. UPDATE NOTIFICATION PREFERENCES
router.put('/preferences', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { emailNotificationsEnabled } = req.body;
    const updated = await updateUserNotificationPreferences(req.user!.userId, {
      emailNotificationsEnabled: Boolean(emailNotificationsEnabled),
    });
    res.json({ success: true, preferences: updated });
  } catch (err: any) {
    const status = err.message.includes('not verified') ? 400 : 500;
    res.status(status).json({ error: err.message });
  }
});

// 7. PUBLIC ONE-CLICK UNSUBSCRIBE VIA TOKEN (No login required)
router.post('/unsubscribe', async (req, res) => {
  const token = (req.query.token as string) || req.body?.token;
  if (!token) {
    return res.status(400).json({ error: 'Unsubscribe token is required.' });
  }

  try {
    const result = await unsubscribeViaToken(token);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 8. TRIGGER MATCH EVALUATION FOR EVENT MEDIA (Organizer & Admin Only)
router.post('/events/:slug/trigger-matches', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const { mediaIds } = req.body;

  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not have permission to trigger notifications for this event.' });
    }

    let targetMediaIds = mediaIds;
    if (!targetMediaIds || !Array.isArray(targetMediaIds) || targetMediaIds.length === 0) {
      const recentMedia = await prisma.media.findMany({
        where: { eventId: event.id, aiStatus: 'DONE' },
        select: { id: true },
        take: 50,
      });
      targetMediaIds = recentMedia.map((m) => m.id);
    }

    const result = await generateCandidateMatchNotifications(event.id, targetMediaIds);
    res.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

