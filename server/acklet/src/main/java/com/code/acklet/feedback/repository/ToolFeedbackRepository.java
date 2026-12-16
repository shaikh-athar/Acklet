package com.code.acklet.feedback.repository;

import com.code.acklet.feedback.entity.ToolFeedback;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.UUID;

@Repository
public interface ToolFeedbackRepository extends JpaRepository<ToolFeedback, UUID> {

    long countByIpHashAndCreatedAtAfter(String ipHash, Instant since);

    boolean existsByIpHashAndToolIdAndQuickRatingIsNotNullAndCreatedAtAfter(
            String ipHash,
            String toolId,
            Instant since
    );
}
