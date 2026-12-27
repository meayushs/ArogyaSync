import { supabase } from "@/integrations/supabase/client";

export interface SignedInUser {
  id: string;
  email: string;
  name: string;
  /** Account-backed onboarding flag from Supabase user_metadata (false locks to onboarding; true/undefined bypasses). */
  onboardingCompleted?: boolean;
}

async function ask(): Promise<SignedInUser | null> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const name: unknown = data.user.user_metadata["full_name"];
  const rawOnboarding: unknown = data.user.user_metadata["onboarding_completed"];
  return {
    id: data.user.id,
    email: data.user.email ?? "",
    name: typeof name === "string" ? name : "",
    ...(typeof rawOnboarding === "boolean" ? { onboardingCompleted: rawOnboarding } : {}),
  };
}

let verified: Promise<SignedInUser | null> | null = null;

/**
 * The signed-in user, confirmed with Supabase once per identity and then remembered,
 * so moving between pages does not wait on a network round trip each time.
 * Only a confirmed user is remembered; the server never keeps one.
 */
export function signedInUser(): Promise<SignedInUser | null> {
  if (typeof window === "undefined") return ask();
  if (verified) return verified;
  const check: Promise<SignedInUser | null> = ask().then(
    (user) => {
      if (!user && verified === check) verified = null;
      return user;
    },
    (error: unknown) => {
      if (verified === check) verified = null;
      throw error;
    },
  );
  verified = check;
  return check;
}

/** Called by the one auth listener whenever the signed-in identity changes. */
export function forgetSignedInUser() {
  verified = null;
}
