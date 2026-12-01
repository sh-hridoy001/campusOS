import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import type { AuditLogAction, UserProfile } from '../types';

export async function logAdminAuditEvent({
  actor,
  action,
  targetLabel,
  details,
}: {
  actor: Pick<UserProfile, 'uid' | 'full_name' | 'email' | 'role'>;
  action: AuditLogAction;
  targetLabel: string;
  details: string;
}): Promise<void> {
  if (actor.role !== 'admin') return;
  try {
    await addDoc(collection(db, 'audit_logs'), {
      action,
      actor_uid: actor.uid,
      actor_name: (actor.full_name || 'BSPI Admin').trim().slice(0, 120),
      actor_email: (actor.email || 'admin@bspi.edu.bd').trim().slice(0, 200),
      target_label: targetLabel.trim().slice(0, 200) || 'BSPI Record',
      details: details.trim().slice(0, 500) || action,
      created_at: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Admin audit log write skipped:', err);
  }
}
