import { Suspense } from 'react';
import SuperAdminApp from '../../components/SuperAdminApp';
import { PageSpinner } from '../../components/ui';


export default function SuperAdminPage() {
  return (
    <Suspense fallback={<div className="admin-boot"><PageSpinner label="Loading the Super Admin console…" /></div>}>
      <SuperAdminApp />
    </Suspense>
  );
}
