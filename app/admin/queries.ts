import { createAdminClient, createClient } from "@/src/lib/supabase/server";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { ADMIN_EMAIL } from "./config";

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

export async function getTotalStorage(): Promise<number> {
  let totalBytes = 0;
  let continuationToken: string | undefined;

  do {
    const res = await r2.send(new ListObjectsV2Command({
      Bucket: process.env.R2_BUCKET_NAME!,
      ContinuationToken: continuationToken,
    }));
    for (const obj of res.Contents ?? []) {
      totalBytes += obj.Size ?? 0;
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  return totalBytes;
}

// Retorna um mapa { clienteId: bytes } varrendo todos os objetos do R2.
// Estrutura esperada das chaves: <pasta>/<clienteId>/...
export async function getStoragePerClient(): Promise<Record<string, number>> {
  const usage: Record<string, number> = {};
  let continuationToken: string | undefined;

  do {
    const res = await r2.send(new ListObjectsV2Command({
      Bucket: process.env.R2_BUCKET_NAME!,
      ContinuationToken: continuationToken,
    }));

    for (const obj of res.Contents ?? []) {
      const parts = obj.Key?.split("/") ?? [];
      // chave: <prefixo>/<clienteId>/arquivo  → parts[1] é o clienteId
      if (parts.length >= 2) {
        const clienteId = parts[1];
        usage[clienteId] = (usage[clienteId] ?? 0) + (obj.Size ?? 0);
      }
    }

    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  return usage;
}

async function checkAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) throw new Error("Não autorizado");
}

export async function getAllClients() {
  await checkAdmin();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("id, nome, nome_projeto, google_sheets_url, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Erro ao buscar clientes: ${error.message}`);
  return data ?? [];
}

export async function getClientData(id: string) {
  await checkAdmin();
  const admin = createAdminClient();
  const [profile, arquivos, panoramas, cronograma, progresso, aprovacoes, reunioes, cuidados, reunioesAgendadas, config, ap3d] = await Promise.all([
    admin.from("profiles").select("*").eq("id", id).single(),
    admin.from("arquivos").select("*").eq("cliente_id", id).neq("categoria", "panorama").order("created_at", { ascending: false }),
    admin.from("arquivos").select("*").eq("cliente_id", id).eq("categoria", "panorama").order("ordem", { ascending: true }).order("created_at", { ascending: false }),
    admin.from("cronograma").select("*").eq("cliente_id", id).order("data_prevista"),
    admin.from("progresso").select("*").eq("cliente_id", id).order("ordem"),
    admin.from("aprovacoes").select("*").eq("cliente_id", id).order("created_at"),
    admin.from("reunioes").select("*").eq("cliente_id", id).order("data_reuniao", { ascending: false }),
    admin.from("cuidados").select("*").eq("cliente_id", id).order("ordem"),
    admin.from("reunioes_agendadas").select("*").eq("cliente_id", id).order("data_reuniao").order("horario"),
    admin.from("portal_config").select("secoes_ocultas, link360_token, link360_ativo").eq("cliente_id", id).maybeSingle(),
    admin.from("apresentacoes3d").select("versao, projeto, tamanho_bytes, publicado_em").eq("cliente_id", id).maybeSingle(),
  ]);
  return {
    config: config.data as { secoes_ocultas: string[]; link360_token: string | null; link360_ativo: boolean } | null,
    profile: profile.data,
    apresentacao3d: (ap3d.data?.versao ? ap3d.data : null) as { versao: string; projeto: string | null; tamanho_bytes: number; publicado_em: string } | null,
    arquivos: arquivos.data ?? [],
    panoramas: panoramas.data ?? [],
    cronograma: cronograma.data ?? [],
    progresso: progresso.data ?? [],
    aprovacoes: aprovacoes.data ?? [],
    reunioes: reunioes.data ?? [],
    cuidados: cuidados.data ?? [],
    reunioesAgendadas: reunioesAgendadas.data ?? [],
  };
}
