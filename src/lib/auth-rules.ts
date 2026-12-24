export interface SignUpFields {
  name: string;
  age: string;
  sex: string;
  email: string;
  password: string;
}

export type FieldErrors = Partial<Record<keyof SignUpFields, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function emailError(email: string) {
  return EMAIL.test(email.trim()) ? undefined : "Enter a valid email address.";
}

export function passwordError(password: string) {
  return password.length >= 8 ? undefined : "Use at least 8 characters.";
}

/** Problems with the sign-up form, keyed by field. Empty when it can be submitted. */
export function signUpErrors(f: SignUpFields): FieldErrors {
  const errors: FieldErrors = {};
  if (f.name.trim().length < 2) errors.name = "Enter your name.";
  const age = Number(f.age);
  if (!/^\d{1,3}$/.test(f.age.trim()) || age < 1 || age > 120) errors.age = "Enter an age between 1 and 120.";
  if (f.sex !== "female" && f.sex !== "male") errors.sex = "Choose one, so ranges that differ for men and women are read correctly.";
  const e = emailError(f.email);
  if (e) errors.email = e;
  const p = passwordError(f.password);
  if (p) errors.password = p;
  return errors;
}

/** Plain-language version of a sign-in service error. */
export function authMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) return "Email or password is incorrect.";
  if (/already registered|already been registered/i.test(message)) return "An account with this email already exists. Sign in instead.";
  if (/email not confirmed/i.test(message)) return "This email is not verified yet. Sign up again with it to get a new code.";
  if (/rate limit|too many/i.test(message)) return "Too many attempts. Wait a minute and try again.";
  if (/password/i.test(message) && /weak|short|least/i.test(message)) return "Choose a stronger password of at least 8 characters.";
  if (/fetch|network/i.test(message)) return "Could not reach the server. Check your connection and try again.";
  return message;
}

/** Sign-up is confirmed with a code of this many digits, sent by email. */
export const OTP_LENGTH = 6;
/** Seconds to wait before another code can be requested. */
export const RESEND_WAIT_SECONDS = 60;

/** The digits of typed or pasted text, cut to the length of a code. */
export function otpDigits(text: string): string {
  return text.replace(/\D/g, "").slice(0, OTP_LENGTH);
}

/** Minutes and seconds left on the resend timer, e.g. 0:42. */
export function countdownText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Plain-language version of a code verification or resend error. */
export function otpMessage(message: string, code?: string): string {
  if (code === "otp_expired" || /expired|invalid/i.test(message)) return "That code is not valid or has expired. Check the digits, or request a new code.";
  if (code === "over_email_send_rate_limit" || /security purposes|rate limit|too many/i.test(message)) return "A code was sent a moment ago. Wait a minute before asking for another.";
  if (/fetch|network/i.test(message)) return "Could not reach the server. Check your connection and try again.";
  return message || "The code could not be checked. Try again.";
}
