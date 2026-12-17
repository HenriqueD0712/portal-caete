import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/src/lib/supabase/server";
import { ADMIN_EMAIL } from "@/app/admin/config";
import { adminPeloToken } from "@/src/lib/apresentacao3d";

// Lista de clientes para o app escolher para quem enviar.
export async function GET(req: NextRequest) {
  if (!(await adminPeloToken(req))) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const admin = createAdminClient();
  const [{ data: perfis }, { data: users }] = await Promise.all([
    admin.from("profiles").select("id, nome, nome_projeto").order("nome"),
    admin.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const adminIds = new Set((users?.users ?? []).filter((u) => u.email === ADMIN_EMAIL).map((u) => u.id));
  return NextResponse.json((perfis ?? []).filter((p) => !adminIds.has(p.id)));
}
