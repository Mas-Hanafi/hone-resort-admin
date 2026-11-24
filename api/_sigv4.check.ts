// Official AWS example (S3 docs, "Authenticating Requests: Using Query Parameters"): presigned GET for
// examplebucket/test.txt, us-east-1, 20130524T000000Z, 86400 s. Run: node api/_sigv4.check.ts
import assert from 'node:assert/strict'
import { presign } from './_sigv4.ts'

const url = presign({
  method: 'GET', host: 'examplebucket.s3.amazonaws.com', path: '/test.txt', region: 'us-east-1',
  accessKey: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  now: new Date('2013-05-24T00:00:00Z'), expires: 86400,
})
assert.equal(new URL(url).searchParams.get('X-Amz-Signature'), 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404')
console.log('sigv4 ok')
