import { fireEvent, render, screen } from '@testing-library/react-native';
import { resolveEnabledModules } from '@vyapora/modules';
import { i18n, initI18n } from '@/i18n';
import { ModuleTabBar } from './module-tab-bar';

beforeAll(() => initI18n('en'));

const salonModules = resolveEnabledModules(['salon', 'attendance', 'staff', 'payroll', 'leave', 'customers']);

describe('ModuleTabBar', () => {
  it('renders Home, the first three modules, then More', async () => {
    await render(<ModuleTabBar modules={salonModules} activePath="/" onNavigate={jest.fn()} />);
    const labels = screen.getAllByRole('tab').map((el) => el.props.accessibilityLabel);
    expect(labels).toEqual([
      i18n.t('home.homeTab'),
      i18n.t('modules.salon.title'),
      i18n.t('modules.attendance.title'),
      i18n.t('modules.staff.title'),
      i18n.t('home.more'),
    ]);
    expect(screen.queryByLabelText(i18n.t('modules.payroll.title'))).toBeNull();
  });

  it('hides More when every module fits', async () => {
    await render(<ModuleTabBar modules={resolveEnabledModules(['staff'])} activePath="/" onNavigate={jest.fn()} />);
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  });

  it('marks the tab for the current path as selected and navigates on press', async () => {
    const onNavigate = jest.fn();
    await render(<ModuleTabBar modules={salonModules} activePath="/m/salon" onNavigate={onNavigate} />);
    expect(screen.getByLabelText(i18n.t('modules.salon.title'))).toBeSelected();
    await fireEvent.press(screen.getByLabelText(i18n.t('modules.staff.title')));
    expect(onNavigate).toHaveBeenCalledWith('/m/staff');
    await fireEvent.press(screen.getByLabelText(i18n.t('home.more')));
    expect(onNavigate).toHaveBeenCalledWith('/more');
  });
});
