import { z } from 'zod';

// Intentional Zod v3 patterns inside a Zod v4.6.7 project to demonstrate VersionGuard diagnostics
export const SignupSchema = z.object({
  email: z.string({ required_error: 'Email is required' }).email(),
  age: z.number({ invalid_type_error: 'Age must be a number' })
});

export function validateSignup(payload: unknown): string[] {
  const result = SignupSchema.safeParse(payload);
  if (!result.success) {
    // Removed in Zod v4 -> VG-ZOD-001 recommends result.error.issues
    return result.error.errors.map((e) => e.message);
  }
  return [];
}
