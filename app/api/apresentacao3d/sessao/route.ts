import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { ADMIN_EMAIL } from "@/app/admin/config";
import { usernameToEmail } from "@/src/config/auth";

// Login do app "Caeté 3D" (só admin). A senha não é guardada no app: ele recebe
// um token de acesso curto e um "refresh" para renovar.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const sb = createSupabaseJsClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const r = typeof body.refresh === "string" && body.refresh
    ? await sb.auth.refreshSession({ refresh_token: body.refresh })
    : await sb.auth.signInWithPassword({ email: usernameToEmail(String(body.email ?? "")), password: String(body.senha ?? "") });

  const s = r.data.session;
  if (r.error || !s || s.user.email !== ADMIN_EMAIL) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  return NextResponse.json({ token: s.access_token, refresh: s.refresh_token, expira: s.expires_at });
}
