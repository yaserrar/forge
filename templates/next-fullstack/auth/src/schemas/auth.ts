import { z } from 'zod';

const email = z.email('Enter a valid email address.');

export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.'),
});
export type SignInValues = z.output<typeof signInSchema>;

export const signUpSchema = z.object({
  name: z.string().trim().min(1, 'Tell us your name.').max(100, 'Keep the name under 100 characters.'),
  email,
  password: z.string().min(8, 'Use at least 8 characters.').max(128, 'Keep the password under 128 characters.'),
});
export type SignUpValues = z.output<typeof signUpSchema>;
