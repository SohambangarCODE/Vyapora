import { useActiveBusiness } from '@/business/use-active-business';
import { JobBoardScreen } from './job-board-screen';
import { MyJobsScreen } from './my-jobs-screen';

/** The Workshop tab: mechanics see their own jobs; owners and managers see the job board. */
export function WorkshopHome() {
  const active = useActiveBusiness();
  return active?.role === 'staff' ? <MyJobsScreen /> : <JobBoardScreen />;
}
