import { Injectable } from '@nestjs/common';
import { ChatService } from '../../chat/chat.service';
import { GmCommandError, intArg, type GmCommand } from '../gm.types';

const count = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

@Injectable()
export class ServerUpdateCommand implements GmCommand {
  readonly name = 'server-update';
  readonly usage = '[minutesToShutdown=1] [minutesToReturn=10]';
  readonly summary = 'Warns everyone online that the server is about to go down for an update (only the message: it stops nothing)';
  constructor(private readonly chat: ChatService) {}

  async run([shutdown = '1', back = '10']: string[]): Promise<string> {
    const minutes = intArg(shutdown, 'minutesToShutdown', 1, 120);
    const returnMinutes = intArg(back, 'minutesToReturn', 1, 600);
    const sent = await this.chat.announceServerMessage(
      `Update on the way: the server goes down in ${count(minutes)} and should be back within ${count(returnMinutes)}. Thank you for your patience!`,
      `update:${Date.now()}`, 'server.update', { minutes, returnMinutes },
    );
    if (!sent) throw new GmCommandError('The announcement could not be sent; see the API log');
    return `Announcement sent: down in ${count(minutes)}, back within ${count(returnMinutes)}. The server is NOT stopped by this command.`;
  }
}
