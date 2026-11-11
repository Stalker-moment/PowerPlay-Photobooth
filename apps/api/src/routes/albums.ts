import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { albumService } from '../services/albumService.js';

const router = Router();

// 1. Create a new shared album
router.post('/', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { title, description, coverUrl } = req.body;
    const album = await albumService.createAlbum(req.user!.userId, {
      title,
      description,
      coverUrl,
    });
    res.status(201).json({ success: true, album });
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 2. List all albums for current user
router.get('/', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const albums = await albumService.getUserAlbums(req.user!.userId);
    res.json({ success: true, count: albums.length, albums });
  } catch (err: any) {
    const status = err.statusCode || 500;
    res.status(status).json({ error: err.message });
  }
});

// 3. Get album details
router.get('/:id', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const album = await albumService.getAlbumDetails(req.params.id, req.user!.userId);
    if (!album) {
      return res.status(404).json({ error: 'Album not found.' });
    }
    res.json({ success: true, album });
  } catch (err: any) {
    const status = err.statusCode || 500;
    res.status(status).json({ error: err.message });
  }
});

// 4. Update album metadata
router.put('/:id', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { title, description, coverUrl } = req.body;
    const album = await albumService.updateAlbum(req.params.id, req.user!.userId, {
      title,
      description,
      coverUrl,
    });
    res.json({ success: true, album });
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 5. Delete album
router.delete('/:id', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await albumService.deleteAlbum(req.params.id, req.user!.userId);
    res.json(result);
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 6. Add media to shared album
router.post('/:id/media', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { mediaIds } = req.body;
    const result = await albumService.addMediaToAlbum(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      mediaIds
    );
    res.status(201).json(result);
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 7. Remove media from shared album
router.delete('/:id/media/:mediaId', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const mediaId = parseInt(req.params.mediaId, 10);
    if (isNaN(mediaId)) {
      return res.status(400).json({ error: 'Valid media ID is required.' });
    }
    const result = await albumService.removeMediaFromAlbum(req.params.id, req.user!.userId, mediaId);
    res.json(result);
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 8. Get media in shared album
router.get('/:id/media', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const page = parseInt(req.query.page as string, 10);
    const limit = parseInt(req.query.limit as string, 10);
    const pagination = (!isNaN(page) || !isNaN(limit)) ? { page: page || 1, limit: limit || 24 } : undefined;
    const result = await albumService.getAlbumMedia(req.params.id, req.user!.userId, req.user!.role, pagination);
    res.json(result);
  } catch (err: any) {
    const status = err.statusCode || 500;
    res.status(status).json({ error: err.message });
  }
});

// 9. Invite member to shared album
router.post('/:id/invitations', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { email, role, expiresInDays } = req.body;
    const result = await albumService.inviteMember(req.params.id, req.user!.userId, {
      email,
      role,
      expiresInDays,
    });
    res.status(201).json(result);
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 10. List album invitations
router.get('/:id/invitations', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await albumService.listInvitations(req.params.id, req.user!.userId);
    res.json(result);
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 11. Revoke album invitation
router.delete('/:id/invitations/:inviteId', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await albumService.revokeInvitation(req.params.id, req.user!.userId, req.params.inviteId);
    res.json(result);
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 12. Accept album invitation
router.post('/:id/invitations/accept', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { token } = req.body;
    const result = await albumService.acceptInvitation(
      req.params.id,
      req.user!.userId,
      req.user!.email,
      token
    );
    const statusCode = result.alreadyMember ? 200 : 201;
    res.status(statusCode).json(result);
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

// 13. Remove member from album / leave album
router.delete('/:id/members/:userId', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await albumService.removeMember(req.params.id, req.user!.userId, req.params.userId);
    res.json(result);
  } catch (err: any) {
    const status = err.statusCode || 400;
    res.status(status).json({ error: err.message });
  }
});

export default router;
