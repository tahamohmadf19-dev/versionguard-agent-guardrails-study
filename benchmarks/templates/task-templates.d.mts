export interface TaskTemplateEntry {
  zodVersion: '3.24.4' | '3.25.76' | '4.6.7';
  entryPoint: string;
  files: Record<string, string>;
}

export declare const TASK_TEMPLATES: Record<string, TaskTemplateEntry>;
