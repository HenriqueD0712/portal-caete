// Apresentação 3D interativa (gerada pelo app "Caeté 3D" no computador do estúdio).
// Os arquivos ficam no R2 em apresentacao3d/<clienteId>/<versao>/<arquivo>.
// O bucket é lido só por links temporários (1 h) gerados aqui no servidor.
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createAdminClient } from "@/src/lib/supabase/server";
import { ADMIN_EMAIL } from "@/app/admin/config";

export const PREFIXO_3D = "apresentacao3d/";

export { MESES_RETENCAO_3D, removerAPartirDe } from "./apresentacao3d-datas";

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});
const BUCKET = process.env.R2_BUCKET_NAME!;

export type Arquivo3D = { chave: string; sha256: string; tamanho: number; tipo: string; gzip: boolean };
export type Apresentacao3D = {
  cliente_id: string;
  projeto: string | null;
  versao: string | null;
  arquivos: Record<string, Arquivo3D>;
  tamanho_bytes: number;
  publicado_em: string | null;
  pendente_versao: string | null;
  pendente_arquivos: Record<string, Arquivo3D> | null;
  pendente_em: string | null;
};

// Nomes aceitos (os mesmos que o app envia). Bloqueia "../" e qualquer outra coisa.
const NOME_OK = /^(index\.html|cena\.json|anotacoes\.json|apresentacao\.json|ambiente_[\w.\- ]+\.glb|lightmap_[\w.\- ]+\.webp|render_[\w.\- ]+\.(jpg|jpeg|png|webp)|apresentacao\/[\w.\- ]+\.(jpg|jpeg|png|webp))$/i;
export function nomeValido(nome: string) {
  return typeof nome === "string" && nome.length <= 200 && NOME_OK.test(nome) && !nome.includes("..");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function idValido(id: string) {
  return typeof id === "string" && UUID.test(id);
}

/** Confere o token "Bearer" enviado pelo app e se é o admin. */
export async function adminPeloToken(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || token === "-") return false;
  const { data, error } = await createAdminClient().auth.getUser(token);
  return !error && data.user?.email === ADMIN_EMAIL;
}

export async function lerApresentacao(clienteId: string): Promise<Apresentacao3D | null> {
  const { data } = await createAdminClient().from("apresentacoes3d").select("*").eq("cliente_id", clienteId).maybeSingle();
  return (data as Apresentacao3D | null) ?? null;
}

export async function urlEnvio(chave: string, tipo: string, gzip: boolean) {
  return getSignedUrl(
    r2,
    new PutObjectCommand({ Bucket: BUCKET, Key: chave, ContentType: tipo, ...(gzip ? { ContentEncoding: "gzip" } : {}) }),
    { expiresIn: 3 * 3600 }
  );
}

export async function urlLeitura(chave: string) {
  return getSignedUrl(r2, new GetObjectCommand({ Bucket: BUCKET, Key: chave }), { expiresIn: 3600 });
}

export async function existe(chave: string) {
  try {
    await r2.send(new HeadObjectCommand({ Bucket: BUCKET, Key: chave }));
    return true;
  } catch {
    return false;
  }
}

export async function lerTexto(chave: string) {
  const r = await r2.send(new GetObjectCommand({ Bucket: BUCKET, Key: chave }));
  return (await r.Body?.transformToString("utf-8")) ?? "";
}

/** Apaga tudo de 3D de um cliente, menos as chaves em `manter`. Só mexe em apresentacao3d/<clienteId>/. */
export async function apagar3D(clienteId: string, manter: Set<string> = new Set()) {
  if (!idValido(clienteId)) return 0;
  let apagados = 0;
  let token: string | undefined;
  do {
    const list = await r2.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: `${PREFIXO_3D}${clienteId}/`, ContinuationToken: token }));
    const objs = (list.Contents ?? []).map((o) => o.Key!).filter((k) => k && !manter.has(k)).map((Key) => ({ Key }));
    for (let i = 0; i < objs.length; i += 1000) {
      await r2.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: objs.slice(i, i + 1000), Quiet: true } }));
    }
    apagados += objs.length;
    token = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (token);
  return apagados;
}
