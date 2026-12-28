import { Suspense } from 'react';
import SuperAdminApp from '../../components/SuperAdminApp';
import { PageSpinner } from '../../components/ui';

export const metadata = {
  title: 'Super Admin console — Scoutdesk',
  description: 'Restricted Scoutdesk administrator console.',
  robots: { index: false, follow: false },
};

export default function SuperAdminPage() {
  return (
    <Suspense fallback={<div className="admin-boot"><PageSpinner label="Loading the Super Admin console…" /></div>}>
      <SuperAdminApp />
    </Suspense>
  );
}
