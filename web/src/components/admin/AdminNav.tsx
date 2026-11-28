import type React from 'react';
import { NavLink } from 'react-router-dom';
import {
  BuildingStorefrontIcon,
  ClipboardDocumentListIcon,
  Cog6ToothIcon,
  CreditCardIcon,
  PhotoIcon,
  Squares2X2Icon,
  UserGroupIcon,
  GlobeAltIcon,
  ChartBarSquareIcon,
  CodeBracketSquareIcon,
  BoltIcon,
  DocumentDuplicateIcon,
  KeyIcon,
  WrenchScrewdriverIcon,
  BuildingOfficeIcon,
  CpuChipIcon,
} from '@heroicons/react/24/outline';

const linkBase =
  'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900';
const linkActive = 'bg-slate-900 text-white hover:bg-slate-900 hover:text-white';

const primary: {
  to: string;
  label: string;
  Icon: (props: { className?: string }) => React.ReactNode;
  end?: boolean;
}[] = [
  { to: '/admin', label: 'Overview', end: true, Icon: ChartBarSquareIcon },
  { to: '/admin/users', label: 'Users & roles', Icon: UserGroupIcon },
  { to: '/admin/catalog', label: 'Catalog', Icon: Squares2X2Icon },
  { to: '/admin/project-hub', label: 'Project hub', Icon: BuildingStorefrontIcon },
  { to: '/admin/sales-channels', label: 'Sales channels', Icon: GlobeAltIcon },
  { to: '/admin/billing', label: 'Billing & subscription', Icon: CreditCardIcon },
  { to: '/admin/audit', label: 'Audit log', Icon: ClipboardDocumentListIcon },
  { to: '/admin/settings', label: 'Settings', Icon: Cog6ToothIcon },
  { to: '/admin/branding', label: 'Branding', Icon: PhotoIcon },
];

const advanced: {
  to: string;
  label: string;
  Icon: (props: { className?: string }) => React.ReactNode;
}[] = [
  { to: '/admin/templates', label: 'Design templates', Icon: DocumentDuplicateIcon },
  { to: '/admin/estimator-templates', label: 'Estimator templates', Icon: ClipboardDocumentListIcon },
  { to: '/admin/webhooks', label: 'Webhooks', Icon: CodeBracketSquareIcon },
  { to: '/admin/api-keys', label: 'API keys', Icon: KeyIcon },
  { to: '/admin/business-units', label: 'Business units', Icon: BuildingOfficeIcon },
  { to: '/admin/oem-partners', label: 'OEM partners', Icon: WrenchScrewdriverIcon },
  { to: '/admin/render-sla', label: 'Render SLA', Icon: CpuChipIcon },
  { to: '/admin/ies', label: 'IES profiles', Icon: BoltIcon },
  { to: '/admin/mes-usage', label: 'MES usage', Icon: WrenchScrewdriverIcon },
];

export function AdminNav() {
  return (
    <nav className="w-56 shrink-0 border-r border-slate-200 bg-white flex flex-col min-h-0">
      <div className="p-3 space-y-1 overflow-y-auto">
        <p className="px-3 pt-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Admin
        </p>
        {primary.map(({ to, label, end, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={!!end}
            className={({ isActive }) => `${linkBase} ${isActive ? linkActive : ''}`}
          >
            <Icon className="size-4 shrink-0 opacity-80" aria-hidden />
            {label}
          </NavLink>
        ))}
        <p className="px-3 pt-4 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Platform
        </p>
        {advanced.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => `${linkBase} ${isActive ? linkActive : ''}`}
          >
            <Icon className="size-4 shrink-0 opacity-80" aria-hidden />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
