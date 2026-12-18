const line = (message: string) => `load: ${message}\n`;

export const log = {
  error: (message: string) => {
    process.stderr.write(line(message));
  },
  info: (message: string) => {
    process.stdout.write(line(message));
  },
};
