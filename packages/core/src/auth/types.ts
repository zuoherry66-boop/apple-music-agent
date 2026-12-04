export interface AuthCredentials {
  bearerToken: string;
  userToken: string;
  storefront?: string;
  language?: string;
  updatedAt?: string;
}

export interface PartialAuthCredentials {
  bearerToken?: string;
  userToken?: string;
  storefront?: string;
  language?: string;
  updatedAt?: string;
}

export interface LoadCredentialsOptions {
  env?: NodeJS.ProcessEnv;
  authFilePath?: string;
}
