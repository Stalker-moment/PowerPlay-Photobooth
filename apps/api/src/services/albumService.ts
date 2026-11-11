import crypto from 'crypto';
import { prisma } from '../prisma.js';
import { checkEventAccess } from '../routes/events.js';

export interface CreateAlbumInput {
  title: string;
  description?: string;
  coverUrl?: string;
}

export interface UpdateAlbumInput {
  title?: string;
  description?: string;
  coverUrl?: string;
}

export interface InviteMemberInput {
  email: string;
  role?: 'CONTRIBUTOR' | 'VIEWER';
  expiresInDays?: number;
}

export const albumService = {
  /**
   * 1. Create a new shared album
   */
  async createAlbum(userId: string, data: CreateAlbumInput) {
    if (!data.title || typeof data.title !== 'string' || data.title.trim().length === 0) {
      throw new Error('Album title is required and cannot be empty.');
    }

    const title = data.title.trim();
    if (title.length > 255) {
      throw new Error('Album title must not exceed 255 characters.');
    }

    return await prisma.$transaction(async (tx: any) => {
      const album = await tx.sharedAlbum.create({
        data: {
          title,
          description: data.description?.trim() || null,
          coverUrl: data.coverUrl?.trim() || null,
          ownerId: userId,
        },
        include: {
          owner: { select: { id: true, name: true, avatarUrl: true } },
        },
      });

      // Automatically register owner as a member with OWNER role
      await tx.sharedAlbumMember.create({
        data: {
          albumId: album.id,
          userId,
          role: 'OWNER',
        },
      });

      return album;
    });
  },

  /**
   * 2. List all albums the user is a member of (as OWNER, CONTRIBUTOR, or VIEWER)
   */
  async getUserAlbums(userId: string) {
    const memberships = await prisma.sharedAlbumMember.findMany({
      where: { userId },
      include: {
        album: {
          include: {
            owner: { select: { id: true, name: true, avatarUrl: true } },
            _count: {
              select: {
                members: true,
                items: true,
              },
            },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    });

    return memberships.map((m: any) => ({
      ...m.album,
      userRole: m.role,
      joinedAt: m.joinedAt,
      memberCount: m.album._count.members,
      itemCount: m.album._count.items,
    }));
  },

  /**
   * 3. Get album details with members list
   */
  async getAlbumDetails(albumId: string, userId: string) {
    const album = await prisma.sharedAlbum.findUnique({
      where: { id: albumId },
      include: {
        owner: { select: { id: true, name: true, avatarUrl: true } },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true, avatarUrl: true } },
          },
          orderBy: { joinedAt: 'asc' },
        },
        _count: {
          select: { items: true },
        },
      },
    });

    if (!album) {
      return null;
    }

    const currentMember = album.members.find((m: any) => m.userId === userId);
    if (!currentMember) {
      const error: any = new Error('Forbidden: You are not a member of this shared album.');
      error.statusCode = 403;
      throw error;
    }

    return {
      ...album,
      currentUserRole: currentMember.role,
      itemCount: album._count.items,
    };
  },

  /**
   * 4. Update album metadata (OWNER only)
   */
  async updateAlbum(albumId: string, userId: string, data: UpdateAlbumInput) {
    const album = await prisma.sharedAlbum.findUnique({
      where: { id: albumId },
      select: { id: true, ownerId: true },
    });

    if (!album) {
      const error: any = new Error('Album not found.');
      error.statusCode = 404;
      throw error;
    }

    if (album.ownerId !== userId) {
      const error: any = new Error('Forbidden: Only the album owner can edit album details.');
      error.statusCode = 403;
      throw error;
    }

    const updateData: any = {};
    if (data.title !== undefined) {
      const cleanTitle = data.title.trim();
      if (!cleanTitle || cleanTitle.length > 255) {
        throw new Error('Title must be between 1 and 255 characters.');
      }
      updateData.title = cleanTitle;
    }
    if (data.description !== undefined) {
      updateData.description = data.description?.trim() || null;
    }
    if (data.coverUrl !== undefined) {
      updateData.coverUrl = data.coverUrl?.trim() || null;
    }

    return await prisma.sharedAlbum.update({
      where: { id: albumId },
      data: updateData,
      include: {
        owner: { select: { id: true, name: true, avatarUrl: true } },
      },
    });
  },

  /**
   * 5. Delete album (OWNER only)
   */
  async deleteAlbum(albumId: string, userId: string) {
    const album = await prisma.sharedAlbum.findUnique({
      where: { id: albumId },
      select: { id: true, ownerId: true },
    });

    if (!album) {
      const error: any = new Error('Album not found.');
      error.statusCode = 404;
      throw error;
    }

    if (album.ownerId !== userId) {
      const error: any = new Error('Forbidden: Only the album owner can delete this album.');
      error.statusCode = 403;
      throw error;
    }

    await prisma.sharedAlbum.delete({
      where: { id: albumId },
    });

    return { success: true, message: 'Shared album deleted successfully.' };
  },

  /**
   * 6. Add media to shared album (OWNER or CONTRIBUTOR)
   * Enforces that the user has legitimate access to each underlying event!
   */
  async addMediaToAlbum(albumId: string, userId: string, userRole: string, mediaIds: number[]) {
    // 6a. Check membership
    const member = await prisma.sharedAlbumMember.findUnique({
      where: { albumId_userId: { albumId, userId } },
    });

    if (!member) {
      const error: any = new Error('Forbidden: You are not a member of this shared album.');
      error.statusCode = 403;
      throw error;
    }

    if (member.role === 'VIEWER') {
      const error: any = new Error('Forbidden: Viewers cannot add photos to this shared album.');
      error.statusCode = 403;
      throw error;
    }

    if (!Array.isArray(mediaIds) || mediaIds.length === 0) {
      throw new Error('mediaIds must be a non-empty array of photo IDs.');
    }

    if (mediaIds.length > 100) {
      throw new Error('Cannot add more than 100 photos at a time.');
    }

    const uniqueMediaIds = [...new Set(mediaIds.map((id) => Number(id)).filter((id) => id > 0))];

    // 6b. Verify media exist, are not expired, and caller has access to the underlying events
    const mediaList = await prisma.media.findMany({
      where: {
        id: { in: uniqueMediaIds },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: {
        id: true,
        eventId: true,
        event: {
          select: {
            id: true,
            slug: true,
            isPublic: true,
            accessMode: true,
            accessKey: true,
            organizerId: true,
          },
        },
      },
    });

    if (mediaList.length === 0) {
      throw new Error('None of the requested media items were found or they have expired.');
    }

    for (const m of mediaList) {
      if (m.event) {
        const access = await checkEventAccess(m.event, { userId, role: userRole });
        if (!access.allowed) {
          const error: any = new Error(
            `Forbidden: You do not have permission to access media ID ${m.id} from event ${m.event.slug}.`
          );
          error.statusCode = 403;
          throw error;
        }
      }
    }

    // 6c. Insert items (skip duplicates atomically)
    let addedCount = 0;
    for (const m of mediaList) {
      try {
        await prisma.sharedAlbumItem.upsert({
          where: {
            albumId_mediaId: {
              albumId,
              mediaId: m.id,
            },
          },
          update: {}, // No-op if duplicate
          create: {
            albumId,
            mediaId: m.id,
            addedByUserId: userId,
          },
        });
        addedCount++;
      } catch {
        // Ignore duplicate key collision
      }
    }

    return {
      success: true,
      addedCount,
      totalRequested: uniqueMediaIds.length,
    };
  },

  /**
   * 7. Remove media from shared album
   * OWNER can remove any item. CONTRIBUTOR can only remove items they added.
   */
  async removeMediaFromAlbum(albumId: string, userId: string, mediaId: number) {
    const member = await prisma.sharedAlbumMember.findUnique({
      where: { albumId_userId: { albumId, userId } },
    });

    if (!member) {
      const error: any = new Error('Forbidden: You are not a member of this shared album.');
      error.statusCode = 403;
      throw error;
    }

    const item = await prisma.sharedAlbumItem.findUnique({
      where: { albumId_mediaId: { albumId, mediaId } },
    });

    if (!item) {
      const error: any = new Error('Photo not found in this album.');
      error.statusCode = 404;
      throw error;
    }

    if (member.role !== 'OWNER' && item.addedByUserId !== userId) {
      const error: any = new Error('Forbidden: Contributors can only remove photos they added.');
      error.statusCode = 403;
      throw error;
    }

    await prisma.sharedAlbumItem.delete({
      where: { id: item.id },
    });

    return { success: true, message: 'Photo removed from shared album.' };
  },

  /**
   * 8. Get media in shared album
   * Crucial security rule: Evaluates underlying event access for the caller on every item!
   * If a member does not have access to an item's event, that item is hidden!
   */
  async getAlbumMedia(
    albumId: string,
    userId: string,
    userRole: string,
    pagination?: { page?: number; limit?: number }
  ) {
    const member = await prisma.sharedAlbumMember.findUnique({
      where: { albumId_userId: { albumId, userId } },
    });

    if (!member) {
      const error: any = new Error('Forbidden: You are not a member of this shared album.');
      error.statusCode = 403;
      throw error;
    }

    const items: any = await prisma.sharedAlbumItem.findMany({
      where: {
        albumId,
        media: {
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      },
      include: {
        addedByUser: { select: { id: true, name: true, avatarUrl: true } },
        media: {
          select: {
            id: true,
            eventId: true,
            type: true,
            thumbnailUrl: true,
            previewUrl: true,
            createdAt: true,
            event: {
              select: {
                id: true,
                slug: true,
                title: true,
                isPublic: true,
                accessMode: true,
                accessKey: true,
                organizerId: true,
              },
            },
          },
        },
      },
      orderBy: { addedAt: 'desc' },
    });

    const visibleItems: any[] = [];
    let hiddenRestrictedCount = 0;

    for (const item of items) {
      if (item.media?.event) {
        const access = await checkEventAccess(item.media.event, { userId, role: userRole });
        if (!access.allowed) {
          hiddenRestrictedCount++;
          continue; // Never leak private event media to unauthorized members
        }
      }

      visibleItems.push({
        id: item.media.id,
        albumItemId: item.id,
        eventId: item.media.eventId,
        eventSlug: item.media?.event?.slug || null,
        eventTitle: item.media?.event?.title || null,
        type: item.media.type,
        thumbnailUrl: item.media.thumbnailUrl,
        previewUrl: item.media.previewUrl,
        createdAt: item.media.createdAt,
        addedAt: item.addedAt,
        addedByUser: item.addedByUser,
      });
    }

    const total = visibleItems.length;
    const page = pagination?.page ? Math.max(1, pagination.page) : 1;
    const limit = pagination?.limit ? Math.min(100, Math.max(1, pagination.limit)) : (pagination ? 24 : total);
    const paged = limit < total ? visibleItems.slice((page - 1) * limit, page * limit) : visibleItems;
    const totalPages = limit > 0 ? Math.ceil(total / limit) : 1;

    return {
      success: true,
      items: paged,
      totalVisible: total,
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
      hiddenRestrictedCount,
    };
  },

  /**
   * 9. Invite a new member to the album (OWNER only)
   */
  async inviteMember(albumId: string, userId: string, input: InviteMemberInput) {
    const album = await prisma.sharedAlbum.findUnique({
      where: { id: albumId },
      select: { id: true, ownerId: true, title: true },
    });

    if (!album) {
      const error: any = new Error('Album not found.');
      error.statusCode = 404;
      throw error;
    }

    if (album.ownerId !== userId) {
      const error: any = new Error('Forbidden: Only the album owner can invite members.');
      error.statusCode = 403;
      throw error;
    }

    const { email, role, expiresInDays } = input;
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      throw new Error('A valid recipient email address is required.');
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanRole = role === 'CONTRIBUTOR' ? 'CONTRIBUTOR' : 'VIEWER';
    const days = expiresInDays && Number(expiresInDays) > 0 ? Number(expiresInDays) : 7;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + days);

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const invitation = await prisma.sharedAlbumInvitation.create({
      data: {
        albumId,
        email: cleanEmail,
        role: cleanRole,
        tokenHash,
        status: 'PENDING',
        invitedByUserId: userId,
        expiresAt,
      },
    });

    return {
      success: true,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
      },
      inviteToken: rawToken,
      inviteLink: `/albums/${album.id}?invite=${rawToken}`,
    };
  },

  /**
   * 10. List album invitations (OWNER only)
   */
  async listInvitations(albumId: string, userId: string) {
    const album = await prisma.sharedAlbum.findUnique({
      where: { id: albumId },
      select: { id: true, ownerId: true },
    });

    if (!album) {
      const error: any = new Error('Album not found.');
      error.statusCode = 404;
      throw error;
    }

    if (album.ownerId !== userId) {
      const error: any = new Error('Forbidden: Only the album owner can view invitations.');
      error.statusCode = 403;
      throw error;
    }

    const invitations = await prisma.sharedAlbumInvitation.findMany({
      where: { albumId, status: 'PENDING' },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return { success: true, count: invitations.length, invitations };
  },

  /**
   * 11. Revoke album invitation (OWNER only)
   */
  async revokeInvitation(albumId: string, userId: string, invitationId: string) {
    const album = await prisma.sharedAlbum.findUnique({
      where: { id: albumId },
      select: { id: true, ownerId: true },
    });

    if (!album) {
      const error: any = new Error('Album not found.');
      error.statusCode = 404;
      throw error;
    }

    if (album.ownerId !== userId) {
      const error: any = new Error('Forbidden: Only the album owner can revoke invitations.');
      error.statusCode = 403;
      throw error;
    }

    const invitation = await prisma.sharedAlbumInvitation.findUnique({
      where: { id: invitationId },
    });

    if (!invitation || invitation.albumId !== albumId) {
      const error: any = new Error('Invitation not found.');
      error.statusCode = 404;
      throw error;
    }

    await prisma.sharedAlbumInvitation.update({
      where: { id: invitationId },
      data: { status: 'REVOKED' },
    });

    return { success: true, message: 'Invitation revoked successfully.' };
  },

  /**
   * 12. Accept album invitation
   * Enforces recipient address verification to prevent token theft / forwarding abuse
   */
  async acceptInvitation(albumId: string, userId: string, userEmail: string, token: string) {
    if (!token || typeof token !== 'string') {
      throw new Error('Invitation token is required.');
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const invitation = await prisma.sharedAlbumInvitation.findUnique({
      where: { tokenHash },
    });

    if (!invitation || invitation.albumId !== albumId) {
      const error: any = new Error('Invalid invitation token for this album.');
      error.statusCode = 404;
      throw error;
    }

    if (invitation.status === 'REVOKED') {
      const error: any = new Error('Forbidden: This invitation has been revoked by the album owner.');
      error.statusCode = 403;
      throw error;
    }

    if (invitation.status === 'EXPIRED' || invitation.expiresAt < new Date()) {
      const error: any = new Error('Forbidden: This invitation has expired.');
      error.statusCode = 403;
      throw error;
    }

    // Recipient verification: token cannot be claimed by another account
    if (invitation.email.toLowerCase() !== userEmail.toLowerCase()) {
      const error: any = new Error(
        `Forbidden: This invitation was issued for ${invitation.email}. You are signed in as ${userEmail}.`
      );
      error.statusCode = 403;
      throw error;
    }

    // Check if user is already a member
    const existingMember = await prisma.sharedAlbumMember.findUnique({
      where: { albumId_userId: { albumId, userId } },
    });

    if (existingMember) {
      return {
        success: true,
        alreadyMember: true,
        message: 'You are already a member of this album.',
        member: existingMember,
      };
    }

    // Transactionally add member and mark invitation as ACCEPTED
    const member = await prisma.$transaction(async (tx: any) => {
      const newMember = await tx.sharedAlbumMember.create({
        data: {
          albumId,
          userId,
          role: invitation.role,
        },
        include: {
          user: { select: { id: true, name: true, email: true, avatarUrl: true } },
        },
      });

      await tx.sharedAlbumInvitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED' },
      });

      return newMember;
    });

    return {
      success: true,
      message: 'Invitation accepted! You are now a member of this shared album.',
      member,
    };
  },

  /**
   * 13. Remove member from album
   * OWNER can remove any member (except cannot remove self).
   * Member can remove themselves (leave album).
   */
  async removeMember(albumId: string, callerUserId: string, targetUserId: string) {
    const album = await prisma.sharedAlbum.findUnique({
      where: { id: albumId },
      select: { id: true, ownerId: true },
    });

    if (!album) {
      const error: any = new Error('Album not found.');
      error.statusCode = 404;
      throw error;
    }

    const callerMember = await prisma.sharedAlbumMember.findUnique({
      where: { albumId_userId: { albumId, userId: callerUserId } },
    });

    if (!callerMember) {
      const error: any = new Error('Forbidden: You are not a member of this album.');
      error.statusCode = 403;
      throw error;
    }

    // Only album OWNER can remove others. Members can only remove themselves (leave).
    if (callerUserId !== targetUserId && callerMember.role !== 'OWNER') {
      const error: any = new Error('Forbidden: Only the album owner can remove members.');
      error.statusCode = 403;
      throw error;
    }

    // Owner cannot leave without deleting the album
    if (targetUserId === album.ownerId) {
      const error: any = new Error('Forbidden: The album owner cannot leave the album. You must delete the album.');
      error.statusCode = 400;
      throw error;
    }

    const targetMember = await prisma.sharedAlbumMember.findUnique({
      where: { albumId_userId: { albumId, userId: targetUserId } },
    });

    if (!targetMember) {
      const error: any = new Error('User is not a member of this album.');
      error.statusCode = 404;
      throw error;
    }

    await prisma.sharedAlbumMember.delete({
      where: { id: targetMember.id },
    });

    return {
      success: true,
      message: callerUserId === targetUserId ? 'You have left the shared album.' : 'Member removed successfully.',
    };
  },
};
