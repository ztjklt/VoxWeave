// Keep the product server in the same Node runtime as the smoke tests.
// The isolated window never has access to a provider credential.
import { serveDesktop } from '../../../desktop/service.js'
if (!process.send || !process.argv[2]) process.exit(1)
const service = await serveDesktop(process.argv[2], { port: 0 })
process.on('disconnect', () => {
  service.close()
  process.exit(0)
})
process.send({ url: service.url, token: service.token })
