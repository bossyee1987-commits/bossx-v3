export type NavMenuId = 'dashboard' | 'accesskey' | 'setting';

export interface NavMenuItem {
  id: NavMenuId;
  label: string;
  description: string;
}

export const NAV_MENUS: NavMenuItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Ringkasan utama ekosistem masternode BossX',
  },
  {
    id: 'accesskey',
    label: 'AccessKey',
    description: 'Pengelolaan kunci akses dan otorisasi node',
  },
  {
    id: 'setting',
    label: 'Setting',
    description: 'Pengaturan tampilan dan preferensi akun BossX',
  },
];
