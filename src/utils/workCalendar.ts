import type { Holiday, User, WorkSchedule } from '../types';

const STANDARD_WORKING_DAYS = [0, 1, 2, 3, 4];

export function workCalendar(schedules: WorkSchedule[], holidays: Holiday[]) {
  const byId = new Map(schedules.filter(item => !item.archivedAt && Array.isArray(item.workingDays)).map(item => [item.id, item]));
  const scheduleFor = (user: User) => byId.get(user.workScheduleId);
  return {
    scheduleFor,
    holidayOn: (date: string) => holidays.find(item => !item.archivedAt &&
      (item.date === date || (item.isRecurring && item.date?.slice(5) === date.slice(5)))),
    isWorkday: (user: User, date: string) => {
      const day = new Date(date + 'T12:00:00Z').getUTCDay();
      return (scheduleFor(user)?.workingDays ?? STANDARD_WORKING_DAYS).includes(day);
    },
  };
}
