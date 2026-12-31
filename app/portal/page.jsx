import { Suspense } from 'react';
import PortalApp from '../../components/PortalApp';
import { PageSpinner } from '../../components/ui';


export default function PortalPage() {
  return (
    <Suspense fallback={<div className="portal-boot"><PageSpinner label="Loading customer portal…" /></div>}>
      <PortalApp />
    </Suspense>
  );
}
