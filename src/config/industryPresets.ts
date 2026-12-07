export type IndustryPresetId = 'agency' | 'ecommerce' | 'consulting' | 'services';

export interface IndustryPreset {
  id: IndustryPresetId;
  name: string;
  description: string;
  badge: string;
  entityLabels: {
    clientsPlural: string;
    clientsSingular: string;
    ordersPlural: string;
    ordersSingular: string;
    invoicesPlural: string;
    expensesPlural: string;
  };
  copyHints: {
    dashboard: string;
    clients: string;
    orders: string;
    invoices: string;
    expenses: string;
    import: string;
    settings: string;
  };
}

export const INDUSTRY_PRESETS: Record<IndustryPresetId, IndustryPreset> = {
  agency: {
    id: 'agency',
    name: 'Agency & Studio',
    description: 'For creative agencies, studios, and marketing teams managing client projects.',
    badge: 'Agency',
    entityLabels: {
      clientsPlural: 'Clients',
      clientsSingular: 'Client',
      ordersPlural: 'Orders',
      ordersSingular: 'Order',
      invoicesPlural: 'Invoices',
      expensesPlural: 'Expenses',
    },
    copyHints: {
      dashboard: 'Track your agency revenue, client projects, and team expenses.',
      clients: 'Manage your agency clients and their contact details.',
      orders: 'Track client orders and project deliverables.',
      invoices: 'Create and send invoices to your clients.',
      expenses: 'Track agency expenses and operational costs.',
      import: 'Import clients, orders, invoices, and expenses from your spreadsheets.',
      settings: 'Configure your agency workspace settings.',
    },
  },
  ecommerce: {
    id: 'ecommerce',
    name: 'E-Commerce & Retail',
    description: 'For online stores, retailers, and product-based businesses.',
    badge: 'E-Commerce',
    entityLabels: {
      clientsPlural: 'Customers',
      clientsSingular: 'Customer',
      ordersPlural: 'Orders',
      ordersSingular: 'Order',
      invoicesPlural: 'Invoices',
      expensesPlural: 'Expenses',
    },
    copyHints: {
      dashboard: 'Monitor your store revenue, customer orders, and inventory expenses.',
      clients: 'Manage your customers and their purchase history.',
      orders: 'Track customer orders and fulfillment status.',
      invoices: 'Generate invoices for your retail transactions.',
      expenses: 'Track store expenses, inventory costs, and overhead.',
      import: 'Import customers, orders, invoices, and expenses from your spreadsheets.',
      settings: 'Configure your store workspace settings.',
    },
  },
  consulting: {
    id: 'consulting',
    name: 'Consulting & Freelance',
    description: 'For consultants, freelancers, and independent professionals.',
    badge: 'Consulting',
    entityLabels: {
      clientsPlural: 'Clients',
      clientsSingular: 'Client',
      ordersPlural: 'Projects',
      ordersSingular: 'Project',
      invoicesPlural: 'Invoices',
      expensesPlural: 'Expenses',
    },
    copyHints: {
      dashboard: 'Track your consulting revenue, client projects, and business expenses.',
      clients: 'Manage your consulting clients and their engagements.',
      orders: 'Track client projects and deliverables.',
      invoices: 'Create and send invoices for your consulting services.',
      expenses: 'Track business expenses and deductible costs.',
      import: 'Import clients, projects, invoices, and expenses from your spreadsheets.',
      settings: 'Configure your consulting workspace settings.',
    },
  },
  services: {
    id: 'services',
    name: 'Local Services',
    description: 'For local service businesses like salons, repair shops, and home services.',
    badge: 'Services',
    entityLabels: {
      clientsPlural: 'Customers',
      clientsSingular: 'Customer',
      ordersPlural: 'Jobs',
      ordersSingular: 'Job',
      invoicesPlural: 'Invoices',
      expensesPlural: 'Expenses',
    },
    copyHints: {
      dashboard: 'Monitor your service revenue, customer jobs, and business expenses.',
      clients: 'Manage your customers and their service history.',
      orders: 'Track customer jobs and service appointments.',
      invoices: 'Generate invoices for your services.',
      expenses: 'Track business expenses and supply costs.',
      import: 'Import customers, jobs, invoices, and expenses from your spreadsheets.',
      settings: 'Configure your service workspace settings.',
    },
  },
};

export const DEFAULT_PRESET: IndustryPresetId = 'agency';

export function getPreset(id: IndustryPresetId | string | null | undefined): IndustryPreset {
  if (id && id in INDUSTRY_PRESETS) {
    return INDUSTRY_PRESETS[id as IndustryPresetId];
  }
  return INDUSTRY_PRESETS[DEFAULT_PRESET];
}

export function resolvePresetId(stored: string | null | undefined): IndustryPresetId {
  if (stored && stored in INDUSTRY_PRESETS) {
    return stored as IndustryPresetId;
  }
  return DEFAULT_PRESET;
}
