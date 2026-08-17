'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from './AdminUsersView.module.css';

interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  isApproved: boolean;
  isAdmin: boolean;
  approvedAt: string | null;
  createdAt: string | null;
  isSelf: boolean;
}

type Filter = 'pending' | 'approved' | 'all';

export function AdminUsersView() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [filter, setFilter] = useState<Filter>('pending');
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/users');
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || 'Failed to load users');
      }
      setUsers(payload.data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const setApproval = async (user: AdminUser, isApproved: boolean) => {
    if (!isApproved && !confirm(`Revoke access for ${user.email}?`)) return;

    setPendingId(user.id);
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isApproved }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || 'Update failed');
      }
      setUsers((current) =>
        current
          ? current.map((u) => (u.id === user.id ? { ...u, isApproved: payload.data.isApproved } : u))
          : current
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setPendingId(null);
    }
  };

  if (error && !users) {
    return <p className={styles.error}>{error}</p>;
  }

  if (!users) {
    return <p className={styles.loading}>Loading users…</p>;
  }

  const pendingCount = users.filter((u) => !u.isApproved).length;
  const visible = users.filter((u) => {
    if (filter === 'pending') return !u.isApproved;
    if (filter === 'approved') return u.isApproved;
    return true;
  });

  return (
    <div>
      <div className={styles.filters}>
        {(['pending', 'approved', 'all'] as Filter[]).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setFilter(option)}
            className={filter === option ? styles.filterActive : styles.filter}
          >
            {option === 'pending' ? `Pending (${pendingCount})` : option === 'approved' ? 'Approved' : 'All'}
          </button>
        ))}
      </div>

      {error && <p className={styles.error}>{error}</p>}

      {visible.length === 0 ? (
        <p className={styles.empty}>
          {filter === 'pending' ? 'No users are waiting for approval.' : 'No users to show.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {visible.map((user) => (
            <li key={user.id} className={styles.row}>
              <div className={styles.identity}>
                {user.image ? (
                  <img src={user.image} alt="" className={styles.avatar} referrerPolicy="no-referrer" />
                ) : (
                  <div className={styles.avatarFallback}>
                    {(user.name || user.email).charAt(0).toUpperCase()}
                  </div>
                )}
                <div className={styles.details}>
                  <span className={styles.name}>{user.name || user.email}</span>
                  <span className={styles.email}>{user.email}</span>
                </div>
              </div>

              <div className={styles.actions}>
                {user.isAdmin && <span className={styles.adminBadge}>Admin</span>}
                <span className={user.isApproved ? styles.approvedBadge : styles.pendingBadge}>
                  {user.isApproved ? 'Approved' : 'Pending'}
                </span>
                {user.isApproved ? (
                  <button
                    type="button"
                    disabled={pendingId === user.id || user.isSelf || user.isAdmin}
                    onClick={() => setApproval(user, false)}
                    className={styles.revokeButton}
                    title={
                      user.isSelf
                        ? 'You cannot revoke your own approval'
                        : user.isAdmin
                          ? 'Admin accounts cannot be revoked here'
                          : undefined
                    }
                  >
                    Revoke
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pendingId === user.id}
                    onClick={() => setApproval(user, true)}
                    className={styles.approveButton}
                  >
                    {pendingId === user.id ? 'Approving…' : 'Approve'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
