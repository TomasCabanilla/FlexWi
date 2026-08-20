/**
 * Subida de archivos a un POST prefirmado de S3/R2.
 *
 * En web se mandaba un `File` del input. En React Native no existe `File`: el selector de
 * documentos devuelve un URI local (`file://…`) y `FormData` acepta un objeto
 * `{ uri, name, type }` que el puente nativo convierte en el cuerpo multipart. TypeScript
 * no conoce esa forma, de ahí el cast.
 *
 * El orden importa: los campos de la política prefirmada van ANTES que el archivo, o S3
 * rechaza el request.
 */
export interface LocalFile {
  uri: string;
  name: string;
  /** MIME real; el backend lo firma, así que tiene que coincidir con el que se pidió. */
  type: string;
}

export async function uploadToPresignedPost(
  url: string,
  fields: Record<string, string>,
  file: LocalFile,
): Promise<void> {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.append(key, value);
  formData.append("file", { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);

  const res = await fetch(url, { method: "POST", body: formData });
  if (!res.ok) throw new Error("No se pudo subir el archivo");
}
