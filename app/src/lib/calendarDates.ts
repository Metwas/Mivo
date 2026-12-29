const p2 = (n: number) => String(n).padStart(2, "0");

export const key = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

export const parse = (value: string) => {
       const [year, month, day] = value.split("-").map(Number);
       return new Date(year, month - 1, day);
};

export const sameDay = (a: Date, b: Date) => key(a) === key(b);

export const addDays = (d: Date, n: number) =>
       new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export const addMonths = (d: Date, n: number) => {
       const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
       return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
};

export const startOfWeek = (d: Date, weekStart: number) =>
       addDays(d, -((d.getDay() - weekStart + 7) % 7));

export const monthGrid = (d: Date, weekStart: number) => {
       const first = new Date(d.getFullYear(), d.getMonth(), 1);
       const lead = (first.getDay() - weekStart + 7) % 7;
       const total = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
       const rows = Math.ceil((lead + total) / 7);
       const start = addDays(first, -lead);
       return Array.from({ length: rows * 7 }, (_, index) => addDays(start, index));
};

export const mins = (time: string) => {
       const [hours, minutes] = time.split(":").map(Number);
       return hours * 60 + minutes;
};

export const fmt = (d: Date, options: Intl.DateTimeFormatOptions) =>
       d.toLocaleDateString("en-GB", options);
