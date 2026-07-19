import { getDeals } from "@/lib/monitor-store";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(){try{return Response.json({deals:await getDeals(),fetchedAt:new Date().toISOString()},{headers:{"Cache-Control":"no-store, max-age=0"}})}catch(error){const message=error instanceof Error?error.message:"Nie udało się pobrać okazji.";return Response.json({deals:[],error:message},{status:500})}}
