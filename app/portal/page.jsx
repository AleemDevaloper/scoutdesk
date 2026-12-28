import { Suspense } from 'react';
import PortalApp from '../../components/PortalApp';
import { PageSpinner } from '../../components/ui';

export const metadata = {
  title: 'Customer portal — Demo keys, team, licences and billing',
  description: 'Sign in to the Scoutdesk customer portal to request a guided demo, manage team invitations, review licences and devices, and handle your subscription.',
  robots: { index: false, follow: false },
};

export default function PortalPage() {
  return (
    <Suspense fallback={<div className="portal-boot"><PageSpinner label="Loading customer portal…" /></div>}>
      <PortalApp />
    </Suspense>
  );
}
