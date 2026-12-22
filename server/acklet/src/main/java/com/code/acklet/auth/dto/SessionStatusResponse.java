package com.code.acklet.auth.dto;

import com.code.acklet.user.dto.UserProfileResponse;
import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionStatusResponse {
    private boolean authenticated;
    private UserProfileResponse profile;
    @JsonIgnore
    private String rotatedAccessToken;
    @JsonIgnore
    private String rotatedRefreshToken;
}
