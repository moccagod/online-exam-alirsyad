import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../users/users.service';
import { matchesPasswordVersion } from './password-version';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly usersService: UsersService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'default-secret',
    });
  }

  async validate(payload: any) {
    if (!payload.sub || !payload.password_version) throw new UnauthorizedException();
    const user = await this.usersService.getCredentialsById(payload.sub);
    if (!user?.is_active || !matchesPasswordVersion(payload.password_version, user.password)) {
      throw new UnauthorizedException('Sesi berakhir. Silakan login kembali.');
    }
    return {
      sub: user.id,
      userid: user.userid,
      role: user.role,
      name: user.name,
      is_active: user.is_active,
    };
  }
}
