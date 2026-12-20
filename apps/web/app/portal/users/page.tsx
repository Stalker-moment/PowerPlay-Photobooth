'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Users, Search, ShieldCheck, UserCheck, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import AdminPortalShell from '../../../components/admin/AdminPortalShell';
import { listAdminUsers, updateUserRole, User } from '../../../lib/api';

type RoleValue = 'ATTENDEE' | 'ORGANIZER' | 'ADMIN';

const ROLE_META: Record<RoleValue, { labelId: string; labelEn: string; badgeCls: string }> = {
  ATTENDEE: {
    labelId: 'Peserta / Tamu',
    labelEn: 'Guest / Attendee',
    badgeCls: 'bg-[#F5E8C2] text-[#48625A] border-[#D4C49C]',
  },
  ORGANIZER: {
    labelId: 'Penyelenggara Acara',
    labelEn: 'Organiser',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  ADMIN: {
    labelId: 'Admin',
    labelEn: 'Admin',
    badgeCls: 'bg-[#FBE7EB] text-[#84254F] border-[#D89AB0]',
  },
};

export default function PortalUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | RoleValue>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listAdminUsers();
      setUsers(list);
    } catch (err: any) {
      setNotice({ text: err?.message || 'Gagal memuat daftar pengguna.', error: true });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const counts = useMemo(() => {
    const c = { ALL: users.length, ATTENDEE: 0, ORGANIZER: 0, ADMIN: 0 };
    for (const u of users) {
      const r = (u.role || 'ATTENDEE').toUpperCase() as RoleValue;
      if (r === 'ADMIN') c.ADMIN++;
      else if (r === 'ORGANIZER') c.ORGANIZER++;
      else c.ATTENDEE++;
    }
    return c;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const r = (u.role || 'ATTENDEE').toUpperCase();
      if (roleFilter !== 'ALL' && r !== roleFilter) return false;
      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phoneNumber || '').toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const handleChangeRole = async (target: User, nextRole: RoleValue, isId: boolean) => {
    setBusyId(target.id);
    setNotice(null);
    try {
      const updated = await updateUserRole(target.id, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, role: updated.role } : u)));
      const label = isId ? ROLE_META[nextRole].labelId : ROLE_META[nextRole].labelEn;
      setNotice({
        text: isId
          ? `Role ${target.name} (${target.email}) berhasil diubah menjadi ${label}.`
          : `Updated ${target.name} (${target.email}) role to ${label}.`,
      });
    } catch (err: any) {
      setNotice({
        text: err?.message || (isId ? 'Gagal mengubah role pengguna.' : 'Failed to update user role.'),
        error: true,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminPortalShell
      titleId="Kelola Pengguna & Role"
      titleEn="Users & Role Management"
      subtitleId="Semua pendaftaran baru otomatis berstatus Peserta / Tamu. Naikkan akun panitia menjadi Penyelenggara atau Admin dari sini."
      subtitleEn="All self-registrations start as Guest. Promote staff accounts to Organiser or Admin here."
      onRefresh={loadUsers}
      refreshing={loading}
    >
      {({ user: currentAdmin, isId }) => (
        <div className="space-y-5">
          {notice && (
            <div
              role={notice.error ? 'alert' : 'status'}
              className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2.5 ${
                notice.error
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {notice.error ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{notice.text}</span>
            </div>
          )}

          {/* Summary Stat Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-4 shadow-2xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6573]">
                {isId ? 'Total Akun' : 'Total Users'}
              </span>
              <p className="font-display text-2xl font-extrabold text-[#1E2D4D] mt-1">{counts.ALL}</p>
            </div>
            <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-4 shadow-2xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6573]">
                {isId ? 'Peserta / Tamu' : 'Guests'}
              </span>
              <p className="font-display text-2xl font-extrabold text-[#48625A] mt-1">{counts.ATTENDEE}</p>
            </div>
            <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-4 shadow-2xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                {isId ? 'Penyelenggara' : 'Organisers'}
              </span>
              <p className="font-display text-2xl font-extrabold text-emerald-800 mt-1">{counts.ORGANIZER}</p>
            </div>
            <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-4 shadow-2xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#84254F]">Admin</span>
              <p className="font-display text-2xl font-extrabold text-[#84254F] mt-1">{counts.ADMIN}</p>
            </div>
          </div>

          {/* Search & Filter Card */}
          <section className="bg-white rounded-2xl border border-[#2B2B2B]/10 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#2B2B2B]/8 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['ALL', isId ? `Semua (${counts.ALL})` : `All (${counts.ALL})`],
                    ['ATTENDEE', isId ? `Tamu (${counts.ATTENDEE})` : `Guests (${counts.ATTENDEE})`],
                    ['ORGANIZER', isId ? `Penyelenggara (${counts.ORGANIZER})` : `Organisers (${counts.ORGANIZER})`],
                    ['ADMIN', `Admin (${counts.ADMIN})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setRoleFilter(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      roleFilter === key
                        ? 'bg-[#84254F] text-white'
                        : 'bg-[#FAF7F0] text-[#48625A] hover:text-[#17352F]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-[#5C6573] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isId ? 'Cari nama, email, atau WA…' : 'Search name, email, or phone…'}
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#2B2B2B]/15 bg-[#FAF7F0]/70 text-xs text-[#17352F] focus:outline-none focus:border-[#84254F] focus:bg-white"
                />
              </div>
            </div>

            {loading ? (
              <div className="p-10 text-center text-xs text-[#5C6573] flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#84254F]" />
                <span>{isId ? 'Memuat daftar pengguna…' : 'Loading users…'}</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#5C6573]">
                <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p>{isId ? 'Tidak ada pengguna yang cocok.' : 'No matching users found.'}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FAF7F0] border-b border-[#2B2B2B]/8 text-[11px] font-bold uppercase tracking-wider text-[#5C6573]">
                      <th className="py-3 px-4">{isId ? 'Pengguna' : 'User'}</th>
                      <th className="py-3 px-4">{isId ? 'Status Wajah' : 'Face'}</th>
                      <th className="py-3 px-4">{isId ? 'Role Saat Ini' : 'Current Role'}</th>
                      <th className="py-3 px-4 text-right">{isId ? 'Ubah Role' : 'Change Role'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2B2B2B]/8 text-xs">
                    {filteredUsers.map((u) => {
                      const currentRole = ((u.role || 'ATTENDEE').toUpperCase() as RoleValue);
                      const meta = ROLE_META[currentRole] || ROLE_META.ATTENDEE;
                      const isSelf = u.id === currentAdmin.id;
                      const isBusy = busyId === u.id;

                      return (
                        <tr key={u.id} className="hover:bg-[#FAF7F0]/60 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#17352F] flex items-center gap-1.5">
                              <span>{u.name}</span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 rounded bg-[#174C48] text-white text-[10px] font-bold">
                                  {isId ? 'Anda' : 'You'}
                                </span>
                              )}
                            </div>
                            <div className="text-[#5C6573] mt-0.5">
                              {u.email}
                              {u.phoneNumber ? ` · ${u.phoneNumber}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {u.hasScannedFace ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                <UserCheck className="w-3.5 h-3.5" />
                                {isId ? 'Terpindai' : 'Scanned'}
                              </span>
                            ) : (
                              <span className="text-[#7A8882]">{isId ? 'Belum' : 'Not yet'}</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${meta.badgeCls}`}
                            >
                              {currentRole === 'ADMIN' && <ShieldCheck className="w-3 h-3" />}
                              <span>{isId ? meta.labelId : meta.labelEn}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {isSelf ? (
                              <span className="text-[11px] text-[#7A8882] italic">
                                {isId ? 'Role aktif Anda terkunci' : 'Own role locked'}
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-2">
                                <select
                                  aria-label={`Role untuk ${u.name}`}
                                  value={currentRole}
                                  disabled={isBusy}
                                  onChange={(e) => void handleChangeRole(u, e.target.value as RoleValue, isId)}
                                  className="h-9 px-2.5 rounded-lg border border-[#2B2B2B]/20 bg-white text-xs font-semibold text-[#17352F] focus:outline-none focus:border-[#84254F] disabled:opacity-50 cursor-pointer"
                                >
                                  <option value="ATTENDEE">{isId ? 'Peserta / Tamu' : 'Guest / Attendee'}</option>
                                  <option value="ORGANIZER">{isId ? 'Penyelenggara Acara' : 'Organiser'}</option>
                                  <option value="ADMIN">Admin</option>
                                </select>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </AdminPortalShell>
  );
}
