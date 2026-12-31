import React, { Suspense, lazy, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PageSpinner } from '../components/ui.jsx';
import '../app/globals.css';
import '../app/styles/marketing.css';
import '../app/styles/pages.css';
import '../app/styles/pages-2.css';
import '../app/styles/portal.css';
import '../app/styles/admin.css';
import '../app/styles/redesign.css';
import MarketingLayout from '../app/(marketing)/layout.jsx';

const Home = lazy(() => import('../app/(marketing)/page.jsx'));
const Features = lazy(() => import('../app/(marketing)/features/page.jsx'));
const WhatsApp = lazy(() => import('../app/(marketing)/whatsapp-automation/page.jsx'));
const AiSales = lazy(() => import('../app/(marketing)/ai-sales-agents/page.jsx'));
const Solutions = lazy(() => import('../app/(marketing)/solutions/page.jsx'));
const Pricing = lazy(() => import('../app/(marketing)/pricing/page.jsx'));
const Demo = lazy(() => import('../app/(marketing)/demo/page.jsx'));
const Download = lazy(() => import('../app/(marketing)/download/page.jsx'));
const Docs = lazy(() => import('../app/(marketing)/docs/page.jsx'));
const Resources = lazy(() => import('../app/(marketing)/resources/page.jsx'));
const Security = lazy(() => import('../app/(marketing)/security/page.jsx'));
const About = lazy(() => import('../app/(marketing)/about/page.jsx'));
const Contact = lazy(() => import('../app/(marketing)/contact/page.jsx'));
const Legal = lazy(() => import('../app/(marketing)/legal/page.jsx'));
const Portal = lazy(() => import('../app/portal/page.jsx'));
const SuperAdmin = lazy(() => import('../app/superadmin/page.jsx'));

const titles = {
  '/': 'Scoutdesk — The local-first sales workspace for WhatsApp conversations',
  '/features': 'Features · Scoutdesk',
  '/whatsapp-automation': 'WhatsApp automation · Scoutdesk',
  '/ai-sales-agents': 'AI sales agents · Scoutdesk',
  '/solutions': 'Solutions · Scoutdesk',
  '/pricing': 'Pricing · Scoutdesk',
  '/demo': 'Guided demo · Scoutdesk',
  '/download': 'Download Scoutdesk for Windows',
  '/docs': 'Scoutdesk documentation',
  '/resources': 'Resources · Scoutdesk',
  '/security': 'Security · Scoutdesk',
  '/about': 'About Scoutdesk',
  '/contact': 'Contact Scoutdesk',
  '/legal': 'Legal · Scoutdesk',
  '/portal': 'Customer portal · Scoutdesk',
  '/superadmin': 'Super Admin console · Scoutdesk',
};

function RouteTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = titles[pathname] || 'Scoutdesk';
    document.documentElement.lang = 'en';
  }, [pathname]);
  return null;
}

function Loading({ label = 'Loading Scoutdesk…' }) {
  return <div className="portal-boot"><PageSpinner label={label} /></div>;
}

function Marketing({ Page }) {
  return <MarketingLayout><Page /></MarketingLayout>;
}

function App() {
  return <><a href="#main-content" className="skip-link">Skip to main content</a><BrowserRouter><RouteTitle /><Suspense fallback={<Loading />}><Routes>
    <Route path="/" element={<Marketing Page={Home} />} />
    <Route path="/features" element={<Marketing Page={Features} />} />
    <Route path="/whatsapp-automation" element={<Marketing Page={WhatsApp} />} />
    <Route path="/ai-sales-agents" element={<Marketing Page={AiSales} />} />
    <Route path="/solutions" element={<Marketing Page={Solutions} />} />
    <Route path="/pricing" element={<Marketing Page={Pricing} />} />
    <Route path="/demo" element={<Marketing Page={Demo} />} />
    <Route path="/download" element={<Marketing Page={Download} />} />
    <Route path="/docs" element={<Marketing Page={Docs} />} />
    <Route path="/resources" element={<Marketing Page={Resources} />} />
    <Route path="/security" element={<Marketing Page={Security} />} />
    <Route path="/about" element={<Marketing Page={About} />} />
    <Route path="/contact" element={<Marketing Page={Contact} />} />
    <Route path="/legal" element={<Marketing Page={Legal} />} />
    <Route path="/portal" element={<Portal />} />
    <Route path="/superadmin" element={<SuperAdmin />} />
    <Route path="*" element={<Marketing Page={Home} />} />
  </Routes></Suspense></BrowserRouter></>;
}

createRoot(document.getElementById('root')).render(<App />);
