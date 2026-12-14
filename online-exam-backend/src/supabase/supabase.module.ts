// src/supabase/supabase.module.ts
import { Module, Global } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Global()
@Module({
  providers: [
    {
      provide: SupabaseClient,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const localPostgrest = configService.get<string>('POSTGREST_URL');
        const url = localPostgrest || configService.get<string>('SUPABASE_URL');
        const key = localPostgrest
          ? configService.get<string>('POSTGREST_JWT')
          : configService.get<string>('SUPABASE_SERVICE_ROLE_KEY') || configService.get<string>('SUPABASE_KEY');

        if (!url || !key) {
          throw new Error('POSTGREST_URL and POSTGREST_JWT (or Supabase credentials) must be provided');
        }
        if (localPostgrest && !configService.get<string>('EXAM_IMAGE_DIR')) {
          throw new Error('EXAM_IMAGE_DIR must be provided with POSTGREST_URL');
        }

        return createClient(url, key, {
          global: localPostgrest ? {
            fetch: (input, init) => {
              const requestUrl = new URL(String(input));
              requestUrl.pathname = requestUrl.pathname.replace(/^\/rest\/v1(?=\/|$)/, '');
              return fetch(requestUrl, init);
            },
          } : undefined,
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        });
      },
    },
  ],
  exports: [SupabaseClient],
})
export class SupabaseModule {}
