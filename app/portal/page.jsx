import { Suspense } from 'react';
import PortalApp from '../../components/PortalApp';
import { PageSpinner } from '../../components/ui';

export const metadata = {
  title: 'Customer portal — Demo keys, team, licences and billing',
  description: 'Sign in to the Scoutdesk customer portal to review licences and devices, manage billing and contact support.',
  robots: { index: false, follow: false },
};

export default function PortalPage() {
  return (
    <Suspense fallback={<div className="portal-boot"><PageSpinner label="Loading customer portal…" /></div>}>
      <PortalApp />
    </Suspense>
  );
}
