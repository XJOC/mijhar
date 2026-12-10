// A small index with Arabic names for the search's tests.
import type { SearchIndex } from '../../api/search';

export const TEST_INDEX: SearchIndex = {
  folders: [
    { id: 1, parent_id: null, name: 'المتجر الإلكتروني' },
    { id: 2, parent_id: 1, name: 'المبيعات' },
    { id: 3, parent_id: 2, name: 'الرياض' },
    { id: 4, parent_id: null, name: 'متجر الجملة' },
    { id: 5, parent_id: 4, name: 'تقارير المرتجعات' },
  ],
  dashboards: [
    { id: 11, folder_id: 2, title: 'مبيعات الشهر' },
    { id: 12, folder_id: 3, title: 'المرتجعات' },
    { id: 41, folder_id: 5, title: 'مرتجعات الموردين' },
  ],
  cards: [
    { id: 111, dashboard_id: 11, title: 'الإيرادات', chart_type: 'kpi' },
    { id: 112, dashboard_id: 11, title: 'قيمة المرتجعات', chart_type: 'kpi' },
    { id: 121, dashboard_id: 12, title: 'المرتجعات حسب السبب', chart_type: 'bar' },
    { id: 122, dashboard_id: 12, title: 'المرتجعات اليومية', chart_type: 'line' },
    { id: 123, dashboard_id: 12, title: 'آخر طلبات المرتجعات', chart_type: 'table' },
    { id: 124, dashboard_id: 12, title: 'مرتجعات المدن', chart_type: 'table' },
    { id: 125, dashboard_id: 12, title: 'نسبة المرتجعات', chart_type: 'kpi' },
    { id: 126, dashboard_id: 12, title: 'تكلفة المرتجعات', chart_type: 'kpi' },
  ],
  databases: [
    {
      id: 7,
      name: 'قاعدة المتجر',
      tables: [
        { name: 'returns', approx_rows: 1920 },
        { name: 'order_items', approx_rows: 412000 },
        { name: 'returns_view', approx_rows: null },
      ],
      tables_unavailable: false,
    },
    { id: 8, name: 'المستودع', tables: null, tables_unavailable: true },
  ],
  truncated: false,
};
