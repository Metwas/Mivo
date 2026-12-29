const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number, precision = 1): string {
       if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
       const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
       const value = bytes / 1024 ** exponent;
       const digits = exponent === 0 ? 0 : value >= 100 ? 0 : precision;
       return `${value.toFixed(digits)} ${BYTE_UNITS[exponent]}`;
}

export function formatDuration(seconds?: number): string {
       if (!seconds || !Number.isFinite(seconds)) return "0:00";
       const total = Math.round(seconds);
       const hours = Math.floor(total / 3600);
       const minutes = Math.floor((total % 3600) / 60);
       const secs = total % 60;
       if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
       return `${minutes}:${String(secs).padStart(2, "0")}`;
}

const dateFormatter = new Intl.DateTimeFormat("en", {
       day: "2-digit",
       month: "short",
       year: "numeric",
});

const shortDateFormatter = new Intl.DateTimeFormat("en", {
       day: "2-digit",
       month: "short",
});

export function formatDate(timestamp: number): string {
       return dateFormatter.format(new Date(timestamp));
}

export function formatShortDate(timestamp: number): string {
       return shortDateFormatter.format(new Date(timestamp));
}

export function relativeDay(timestamp: number): string {
       const now = new Date();
       const date = new Date(timestamp);
       const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
       const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
       const diff = Math.round((start - day) / 86_400_000);

       if (diff <= 0) return "Today";
       if (diff === 1) return "Yesterday";
       if (diff < 7) return `${diff} days ago`;
       if (diff < 30) return `${Math.floor(diff / 7)} week${diff >= 14 ? "s" : ""} ago`;
       if (diff < 365) return `${Math.floor(diff / 30)} month${diff >= 60 ? "s" : ""} ago`;
       return `${Math.floor(diff / 365)} year${diff >= 730 ? "s" : ""} ago`;
}

export function plural(count: number, singular: string, pluralForm?: string): string {
       return `${count} ${count === 1 ? singular : pluralForm ?? `${singular}s`}`;
}

export function stripExtension(filename: string): string {
       const index = filename.lastIndexOf(".");
       return index > 0 ? filename.slice(0, index) : filename;
}

export function extensionOf(filename: string): string {
       const index = filename.lastIndexOf(".");
       return index > 0 ? filename.slice(index + 1).toUpperCase() : "";
}
