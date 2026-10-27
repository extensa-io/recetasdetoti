'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from './AdminUsersView.module.css';

interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  isAdmin: boolean;
}

export function AdminUsersView() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  if (error && !users) {
    return <p className={styles.error}>{error}</p>;
  }

  if (!users) {
    return <p className={styles.loading}>Loading users…</p>;
  }

  return (
    <div>
      {error && <p className={styles.error}>{error}</p>}

      {users.length === 0 ? (
        <p className={styles.empty}>No users have signed in yet.</p>
      ) : (
        <ul className={styles.list}>
          {users.map((user) => (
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
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
