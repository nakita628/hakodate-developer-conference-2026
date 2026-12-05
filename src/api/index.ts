import { OpenAPIHono } from '@hono/zod-openapi'
import { Effect } from 'effect'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'

import {
  deleteAuthDevicesIdRouteHandler,
  deleteNotificationsRouteHandler,
  deletePostsPostIdBookmarkRouteHandler,
  deletePostsPostIdCommentsCommentIdRouteHandler,
  deletePostsPostIdLikeRouteHandler,
  deletePostsPostIdRepostRouteHandler,
  deletePostsPostIdRouteHandler,
  deleteUsersMeRouteHandler,
  deleteUsersUsernameFollowRouteHandler,
  getAuthDevicesRouteHandler,
  getAuthMeRouteHandler,
  getLinkPreviewRouteHandler,
  getMediaPrefixFilenameRouteHandler,
  getNotificationsRouteHandler,
  getPostsPostIdCommentsRouteHandler,
  getPostsPostIdRouteHandler,
  getPostsRouteHandler,
  getUsersRouteHandler,
  getUsersSuggestedRouteHandler,
  getUsersUsernameFollowersRouteHandler,
  getUsersUsernameFollowingRouteHandler,
  getUsersUsernameRouteHandler,
  patchUsersMeRouteHandler,
  postAuthLoginRouteHandler,
  postAuthLogoutAllRouteHandler,
  postAuthLogoutRouteHandler,
  postAuthSignupRouteHandler,
  postAuthTotpConfirmRouteHandler,
  postAuthTotpRecoveryCodesRouteHandler,
  postAuthTotpSetupRouteHandler,
  postAuthTotpVerifyRouteHandler,
  postNotificationsReadRouteHandler,
  postPostsPostIdCommentsRouteHandler,
  postPostsRouteHandler,
  putPostsPostIdBookmarkRouteHandler,
  putPostsPostIdLikeRouteHandler,
  putPostsPostIdRepostRouteHandler,
  putUsersUsernameFollowRouteHandler,
} from '@/api/handlers'
import type { Env } from '@/api/lib'
import { auth, clientInfo, mfa } from '@/api/middleware'
import {
  deleteAuthDevicesIdRoute,
  deleteNotificationsRoute,
  deletePostsPostIdBookmarkRoute,
  deletePostsPostIdCommentsCommentIdRoute,
  deletePostsPostIdLikeRoute,
  deletePostsPostIdRepostRoute,
  deletePostsPostIdRoute,
  deleteUsersMeRoute,
  deleteUsersUsernameFollowRoute,
  getAuthDevicesRoute,
  getAuthMeRoute,
  getLinkPreviewRoute,
  getMediaPrefixFilenameRoute,
  getNotificationsRoute,
  getPostsPostIdCommentsRoute,
  getPostsPostIdRoute,
  getPostsRoute,
  getUsersRoute,
  getUsersSuggestedRoute,
  getUsersUsernameFollowersRoute,
  getUsersUsernameFollowingRoute,
  getUsersUsernameRoute,
  patchUsersMeRoute,
  postAuthLoginRoute,
  postAuthLogoutAllRoute,
  postAuthLogoutRoute,
  postAuthSignupRoute,
  postAuthTotpConfirmRoute,
  postAuthTotpRecoveryCodesRoute,
  postAuthTotpSetupRoute,
  postAuthTotpVerifyRoute,
  postNotificationsReadRoute,
  postPostsPostIdCommentsRoute,
  postPostsRoute,
  putPostsPostIdBookmarkRoute,
  putPostsPostIdLikeRoute,
  putPostsPostIdRepostRoute,
  putUsersUsernameFollowRoute,
} from '@/api/routes'

export const app = new OpenAPIHono<Env>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return c.json(
        {
          type: '/problems/validation-failed',
          title: 'Validation Failed',
          status: 422,
          detail: 'リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。',
          instance: c.req.path,
          errors: result.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        } as const,
        422,
        { 'Content-Type': 'application/problem+json' },
      )
    }
  },
}).basePath('/api')

app.use(
  '*',
  secureHeaders({
    strictTransportSecurity: 'max-age=63072000',
    xFrameOptions: 'DENY',
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
  }),
)
app.use('*', clientInfo)
app.use('*', csrf())
app.use('*', auth)
app.use('*', mfa)

app.onError((err, c) => {
  if (err instanceof HTTPException && err.status === 403) {
    return c.json(
      {
        type: '/problems/forbidden',
        title: 'Forbidden',
        status: 403,
        detail: '別のサイトからのリクエストは受け付けません',
        instance: c.req.path,
      } as const,
      403,
      { 'Content-Type': 'application/problem+json' },
    )
  }
  if (err instanceof HTTPException && err.status < 500) {
    return c.json(
      {
        type: '/problems/validation-failed',
        title: 'Validation Failed',
        status: 422,
        detail: 'リクエストの本文を解釈できません。',
        instance: c.req.path,
        errors: [],
      } as const,
      422,
      { 'Content-Type': 'application/problem+json' },
    )
  }
  Effect.runSync(Effect.logError('unhandled error', err))
  return c.json(
    {
      type: '/problems/internal-server-error',
      title: 'Internal Server Error',
      status: 500,
      detail: '予期しないエラーが発生しました。',
      instance: c.req.path,
    } as const,
    500,
    { 'Content-Type': 'application/problem+json' },
  )
})

export const api = app
  .openapi(postAuthSignupRoute, postAuthSignupRouteHandler)
  .openapi(postAuthLoginRoute, postAuthLoginRouteHandler)
  .openapi(postAuthLogoutRoute, postAuthLogoutRouteHandler)
  .openapi(postAuthTotpSetupRoute, postAuthTotpSetupRouteHandler)
  .openapi(postAuthTotpConfirmRoute, postAuthTotpConfirmRouteHandler)
  .openapi(postAuthTotpVerifyRoute, postAuthTotpVerifyRouteHandler)
  .openapi(postAuthTotpRecoveryCodesRoute, postAuthTotpRecoveryCodesRouteHandler)
  .openapi(postAuthLogoutAllRoute, postAuthLogoutAllRouteHandler)
  .openapi(getAuthDevicesRoute, getAuthDevicesRouteHandler)
  .openapi(deleteAuthDevicesIdRoute, deleteAuthDevicesIdRouteHandler)
  .openapi(getAuthMeRoute, getAuthMeRouteHandler)
  .openapi(getUsersRoute, getUsersRouteHandler)
  .openapi(getUsersSuggestedRoute, getUsersSuggestedRouteHandler)
  .openapi(getUsersUsernameRoute, getUsersUsernameRouteHandler)
  .openapi(getUsersUsernameFollowersRoute, getUsersUsernameFollowersRouteHandler)
  .openapi(getUsersUsernameFollowingRoute, getUsersUsernameFollowingRouteHandler)
  .openapi(patchUsersMeRoute, patchUsersMeRouteHandler)
  .openapi(deleteUsersMeRoute, deleteUsersMeRouteHandler)
  .openapi(putUsersUsernameFollowRoute, putUsersUsernameFollowRouteHandler)
  .openapi(deleteUsersUsernameFollowRoute, deleteUsersUsernameFollowRouteHandler)
  .openapi(getPostsRoute, getPostsRouteHandler)
  .openapi(postPostsRoute, postPostsRouteHandler)
  .openapi(getPostsPostIdRoute, getPostsPostIdRouteHandler)
  .openapi(deletePostsPostIdRoute, deletePostsPostIdRouteHandler)
  .openapi(putPostsPostIdRepostRoute, putPostsPostIdRepostRouteHandler)
  .openapi(deletePostsPostIdRepostRoute, deletePostsPostIdRepostRouteHandler)
  .openapi(putPostsPostIdLikeRoute, putPostsPostIdLikeRouteHandler)
  .openapi(deletePostsPostIdLikeRoute, deletePostsPostIdLikeRouteHandler)
  .openapi(putPostsPostIdBookmarkRoute, putPostsPostIdBookmarkRouteHandler)
  .openapi(deletePostsPostIdBookmarkRoute, deletePostsPostIdBookmarkRouteHandler)
  .openapi(getPostsPostIdCommentsRoute, getPostsPostIdCommentsRouteHandler)
  .openapi(postPostsPostIdCommentsRoute, postPostsPostIdCommentsRouteHandler)
  .openapi(deletePostsPostIdCommentsCommentIdRoute, deletePostsPostIdCommentsCommentIdRouteHandler)
  .openapi(getNotificationsRoute, getNotificationsRouteHandler)
  .openapi(deleteNotificationsRoute, deleteNotificationsRouteHandler)
  .openapi(postNotificationsReadRoute, postNotificationsReadRouteHandler)
  .openapi(getMediaPrefixFilenameRoute, getMediaPrefixFilenameRouteHandler)
  .openapi(getLinkPreviewRoute, getLinkPreviewRouteHandler)
