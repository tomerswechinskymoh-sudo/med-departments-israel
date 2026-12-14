import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { randomUUID,createHash } from 'node:crypto';
import { prisma } from '../../src/lib/prisma';
import { hashPassword } from '../../src/lib/password';
assert.equal(new URL(process.env.DATABASE_URL!).hostname,process.env.USAGE_TEST_HOST);
assert.equal(new URL(process.env.DATABASE_URL!).hostname,'ep-young-fog-am9ci734.c-5.us-east-1.aws.neon.tech');
async function main(){
  const name='202612140001_usage_analytics',sql=readFileSync(`prisma/migrations/${name}/migration.sql`,'utf8'),checksum=createHash('sha256').update(sql).digest('hex');
  await prisma.$transaction(async tx=>{
    for(const statement of sql.split(';').filter(s=>s.trim()))await tx.$executeRawUnsafe(statement);
    const applied=await tx.$queryRaw<{checksum:string}[]>`SELECT checksum FROM "_prisma_migrations" WHERE migration_name=${name} AND finished_at IS NOT NULL`;
    if(applied.length)assert.equal(applied[0].checksum,checksum);
    else await tx.$executeRaw`INSERT INTO "_prisma_migrations" (id,checksum,migration_name,started_at,finished_at,applied_steps_count) VALUES (${randomUUID()},${checksum},${name},NOW(),NOW(),1)`;
  },{timeout:30000});
  const prefix='usage-test-'+randomUUID(),password='Synthetic-Usage-Test-2026!';
  const users=await Promise.all(['ADMIN','STUDENT','RESIDENT'].map((roleKey,i)=>hashPassword(password).then(passwordHash=>prisma.user.create({data:{email:`${prefix}-${i}@example.invalid`,fullName:`בדיקת שימוש ${i}`,passwordHash,roleKey:roleKey as 'ADMIN'|'STUDENT'|'RESIDENT',emailVerified:true,verificationStatus:'VERIFIED'}}))));
  const fixture={prefix,password,admin:users[0].id,member:users[1].id,other:users[2].id,emails:users.map(u=>u.email)};
  writeFileSync('/private/tmp/hitmachut-usage-fixture.json',JSON.stringify(fixture),{mode:0o600});
  console.log(JSON.stringify({isolatedMigration:true,syntheticUsers:3,realEmailsSent:0}));
}
main().catch(e=>{console.error(e.code??e.name,e.message?.split('\n').slice(-4).join('\n'));process.exitCode=1}).finally(()=>prisma.$disconnect());
