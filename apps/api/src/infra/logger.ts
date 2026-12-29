import { getTraceId, Injectable, Singleton, Stateless } from "hono-forge";

@Injectable()
@Singleton()
@Stateless()
export class Logger {
  info(data: object, message = "") {
    console.log(JSON.stringify({ time: new Date().toISOString(), traceId: getTraceId(), message, ...data }));
  }

  error(data: object, message = "") {
    console.error(JSON.stringify({ time: new Date().toISOString(), traceId: getTraceId(), message, ...data }));
  }
}
